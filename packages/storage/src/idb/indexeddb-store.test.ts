import 'fake-indexeddb/auto';
import type { Override } from '@component-atlas/schema';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
// What engine 0.3.0, the first build with a history, made of a corpus page.
import engine030 from '../../../../fixtures/legacy-analyses/engine-0.3.0.shop-books-toscrape.json';
import { StorageError } from '../errors';
import type { RetentionPolicy } from '../retention';
import type { AtlasStore } from '../store';
import { atom, newScan, newThumbnail } from '../testing/records';
import { createIndexedDbStore } from './indexeddb-store';
import { MIGRATIONS, STORES, type Migration } from './migrations';

const RELAXED: RetentionPolicy = {
  maxScansPerPage: 20,
  maxTotalBytes: 50_000_000,
  maxThumbnailBytesPerScan: 1_000_000,
};
const SHOP = 'https://shop.example.com';
const HOME = `${SHOP}/`;
const SHOES = `${SHOP}/shoes`;

const stores: AtlasStore[] = [];
function open(retention = RELAXED, factory = new IDBFactory()) {
  let id = 0;
  const store = createIndexedDbStore({
    factory,
    name: 'atlas-test',
    retention,
    now: () => 5_000,
    newId: () => `override-${++id}`,
  });
  stores.push(store);
  return store;
}

afterEach(() => {
  stores.splice(0).forEach((store) => {
    store.close();
  });
  vi.restoreAllMocks();
});

const hide: Override = {
  kind: 'hide',
  target: {
    id: '0123456789abcdef',
    atoms: ['0123456789abcdef'],
    shapes: ['fedcba9876543210'],
    tag: 'div',
    role: null,
    classTokens: [],
    name: 'Card',
  },
};

async function rejection(promise: Promise<unknown>): Promise<StorageError> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  if (!(error instanceof StorageError)) throw new Error(`expected a StorageError, got ${String(error)}`);
  return error;
}

describe('IndexedDB store', () => {
  it('saves scans and lists them per page and per site, newest first', async () => {
    const store = open();
    await store.saveScan(newScan('s1', { page: HOME, scannedAt: 1 }));
    await store.saveScan(newScan('s2', { page: SHOES, scannedAt: 2 }));
    const { scan } = await store.saveScan(newScan('s3', { page: HOME, scannedAt: 3 }));

    expect(scan.bytes).toBeGreaterThan(0);
    expect((await store.listScans({ page: HOME })).map(({ id }) => id)).toEqual(['s3', 's1']);
    expect((await store.listScans({ site: SHOP })).map(({ id }) => id)).toEqual(['s3', 's2', 's1']);
    expect((await store.listPages(SHOP)).map(({ key }) => key)).toEqual([HOME, SHOES]);
    expect(await store.loadAnalysis('s2')).toEqual(newScan('s2').analysis);
    expect(await store.usage()).toEqual({ scans: 3, bytes: expect.any(Number) as number });
  });

  it('keeps the latest scans of each page and evicts older ones with their analyses', async () => {
    const store = open({ ...RELAXED, maxScansPerPage: 2 });
    await store.saveScan(newScan('s1', { scannedAt: 1 }));
    await store.saveScan(newScan('s2', { scannedAt: 2 }));
    const { evicted } = await store.saveScan(newScan('s3', { scannedAt: 3 }));

    expect(evicted.map(({ id }) => id)).toEqual(['s1']);
    expect((await store.listScans({ page: HOME })).map(({ id }) => id)).toEqual(['s3', 's2']);
    expect((await rejection(store.loadAnalysis('s1'))).code).toBe('not_found');
  });

  it('evicts the oldest scans of any page once the size cap is reached', async () => {
    const probe = open();
    const { scan } = await probe.saveScan(newScan('probe', { padding: 2000 }));
    const store = open({ ...RELAXED, maxTotalBytes: scan.bytes * 2 + 10 });

    await store.saveScan(newScan('s1', { page: SHOES, scannedAt: 1, padding: 2000 }));
    await store.saveScan(newScan('s2', { page: HOME, scannedAt: 2, padding: 2000 }));
    const { evicted } = await store.saveScan(newScan('s3', { page: HOME, scannedAt: 3, padding: 2000 }));

    expect(evicted.map(({ id }) => id)).toEqual(['s1']);
    expect((await store.listScans({ site: SHOP })).map(({ id }) => id)).toEqual(['s3', 's2']);
    expect((await store.usage()).bytes).toBeLessThanOrEqual(scan.bytes * 2 + 10);
  });

  it('refuses a scan larger than the whole cap, and keeps the history it has', async () => {
    const store = open({ ...RELAXED, maxTotalBytes: 2_000 });
    await store.saveScan(newScan('small'));
    expect((await rejection(store.saveScan(newScan('huge', { padding: 5_000 })))).code).toBe('too_large');
    expect((await store.listScans({ page: HOME })).map(({ id }) => id)).toEqual(['small']);
  });

  it('deletes a scan, and the page record with it once nothing else refers to it', async () => {
    const store = open();
    await store.saveScan(newScan('s1', { page: HOME }));
    await store.saveScan(newScan('s2', { page: SHOES }));
    await store.addOverride({ pageKey: SHOES, origin: SHOP, override: hide });

    await store.deleteScan('s1');
    await store.deleteScan('s2');
    expect(await store.listScans({ site: SHOP })).toEqual([]);
    // The overrides keep the shoes page; nothing keeps the home page.
    expect((await store.listPages(SHOP)).map(({ key }) => key)).toEqual([SHOES]);
  });

  it('clears one site and leaves the others alone', async () => {
    const store = open();
    await store.saveScan(newScan('shop', { page: HOME }));
    await store.saveScan(newScan('docs', { page: 'https://docs.example.org/guide' }));
    await store.addOverride({ pageKey: HOME, origin: SHOP, override: hide });

    await store.clearSite(SHOP);
    expect(await store.listScans({ site: SHOP })).toEqual([]);
    expect(await store.listPages(SHOP)).toEqual([]);
    expect(await store.listOverrides(HOME)).toEqual([]);
    expect((await store.listScans({ site: 'https://docs.example.org' })).map(({ id }) => id)).toEqual([
      'docs',
    ]);
  });

  it('keeps each page’s override log in order, apart from scans and their eviction', async () => {
    const store = open({ ...RELAXED, maxScansPerPage: 1 });
    await store.saveScan(newScan('s1', { scannedAt: 1 }));
    const first = await store.addOverride({ pageKey: HOME, origin: SHOP, override: hide });
    const second = await store.addOverride({
      pageKey: HOME,
      origin: SHOP,
      override: { kind: 'rename', target: hide.target, name: 'Tile' },
    });
    await store.saveScan(newScan('s2', { scannedAt: 2 })); // evicts s1

    expect(first).toMatchObject({ id: 'override-1', seq: 0, createdAt: 5_000 });
    expect((await store.listOverrides(HOME)).map(({ id, seq }) => [id, seq])).toEqual([
      ['override-1', 0],
      ['override-2', 1],
    ]);
    await store.removeOverride(second.id);
    expect((await store.listOverrides(HOME)).map(({ id }) => id)).toEqual(['override-1']);
    expect(await store.listOverrides(SHOES)).toEqual([]);
  });

  it('reports a stored record that no longer fits its schema instead of returning it', async () => {
    const factory = new IDBFactory();
    const store = open(RELAXED, factory);
    await store.saveScan(newScan('s1'));
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = factory.open('atlas-test');
      request.onsuccess = () => {
        resolve(request.result);
      };
    });
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORES.scans, 'readwrite');
      tx.objectStore(STORES.scans).put({ id: 'junk', pageKey: HOME, origin: SHOP, scannedAt: 2 });
      tx.oncomplete = () => {
        resolve();
      };
    });
    db.close();

    const error = await rejection(store.listScans({ page: HOME }));
    expect(error.code).toBe('corrupt_record');
    expect(error.message).toMatch(/A saved scan no longer fits its schema/);
  });

  describe('thumbnails', () => {
    it('saves a scan’s thumbnails, lists them, and counts their bytes in the scan’s size', async () => {
      const store = open();
      const { scan } = await store.saveScan(newScan('s1'));
      const { saved, overBudget, evicted } = await store.saveThumbnails('s1', [
        newThumbnail(atom(1), 300, 4),
        newThumbnail(atom(2), 200, 9),
      ]);

      expect(saved).toEqual([atom(1), atom(2)]);
      expect(overBudget).toEqual([]);
      expect(evicted).toEqual([]);
      const listed = await store.listThumbnails('s1');
      expect(listed.map(({ atomId, node, data }) => [atomId, node, data.byteLength])).toEqual([
        [atom(1), 4, 300],
        [atom(2), 9, 200],
      ]);
      expect(listed[0]?.data).toBeInstanceOf(Uint8Array);
      const [stored] = await store.listScans({ page: HOME });
      expect(stored?.bytes).toBe(scan.bytes + 500);
      expect((await store.usage()).bytes).toBe(scan.bytes + 500);
    });

    it('replaces a thumbnail of the same atom and counts only the new one', async () => {
      const store = open();
      const { scan } = await store.saveScan(newScan('s1'));
      await store.saveThumbnails('s1', [newThumbnail(atom(1), 300)]);
      await store.saveThumbnails('s1', [newThumbnail(atom(1), 120, 7)]);

      expect((await store.listThumbnails('s1')).map(({ node, data }) => [node, data.byteLength])).toEqual([
        [7, 120],
      ]);
      expect((await store.listScans({ page: HOME }))[0]?.bytes).toBe(scan.bytes + 120);
    });

    it('keeps thumbnails within the scan’s budget and reports the ones left out', async () => {
      const store = open({ ...RELAXED, maxThumbnailBytesPerScan: 500 });
      await store.saveScan(newScan('s1'));
      const first = await store.saveThumbnails('s1', [
        newThumbnail(atom(1), 300),
        newThumbnail(atom(2), 300),
      ]);
      const second = await store.saveThumbnails('s1', [newThumbnail(atom(3), 200), newThumbnail(atom(4), 1)]);

      expect(first).toMatchObject({ saved: [atom(1)], overBudget: [atom(2)] });
      expect(second).toMatchObject({ saved: [atom(3)], overBudget: [atom(4)] });
      expect((await store.listThumbnails('s1')).map(({ atomId }) => atomId)).toEqual([atom(1), atom(3)]);
    });

    it('refuses thumbnails for a scan that is no longer saved', async () => {
      const store = open();
      expect((await rejection(store.saveThumbnails('gone', [newThumbnail(atom(1))]))).code).toBe('not_found');
      expect(await store.listThumbnails('gone')).toEqual([]);
    });

    it('evicts the oldest scans, with their thumbnails, once thumbnails take the history past its cap', async () => {
      const probe = open();
      const { scan } = await probe.saveScan(newScan('probe'));
      const store = open({ ...RELAXED, maxTotalBytes: scan.bytes * 2 + 1_000 });
      await store.saveScan(newScan('s1', { scannedAt: 1 }));
      await store.saveThumbnails('s1', [newThumbnail(atom(1), 400)]);
      await store.saveScan(newScan('s2', { scannedAt: 2 }));

      const { evicted } = await store.saveThumbnails('s2', [newThumbnail(atom(2), 700)]);
      expect(evicted.map(({ id }) => id)).toEqual(['s1']);
      expect(await store.listThumbnails('s1')).toEqual([]);
      expect(await store.listThumbnails('s2')).toHaveLength(1);
      expect((await store.usage()).bytes).toBeLessThanOrEqual(scan.bytes * 2 + 1_000);
    });

    it('goes with its scan when the scan is evicted per page, deleted, or its site cleared', async () => {
      const store = open({ ...RELAXED, maxScansPerPage: 1 });
      await store.saveScan(newScan('s1', { page: HOME, scannedAt: 1 }));
      await store.saveThumbnails('s1', [newThumbnail(atom(1))]);
      await store.saveScan(newScan('s2', { page: HOME, scannedAt: 2 })); // evicts s1
      await store.saveThumbnails('s2', [newThumbnail(atom(1))]);
      await store.saveScan(newScan('s3', { page: SHOES, scannedAt: 3 }));
      await store.saveThumbnails('s3', [newThumbnail(atom(1)), newThumbnail(atom(2))]);
      await store.saveScan(newScan('docs', { page: 'https://docs.example.org/guide' }));
      await store.saveThumbnails('docs', [newThumbnail(atom(1))]);

      expect(await store.listThumbnails('s1')).toEqual([]);
      await store.deleteScan('s2');
      expect(await store.listThumbnails('s2')).toEqual([]);
      await store.clearSite(SHOP);
      expect(await store.listThumbnails('s3')).toEqual([]);
      expect(await store.listThumbnails('docs')).toHaveLength(1);
    });

    it('reports a stored thumbnail that no longer fits its schema', async () => {
      const factory = new IDBFactory();
      const store = open(RELAXED, factory);
      await store.saveScan(newScan('s1'));
      const db = await new Promise<IDBDatabase>((resolve) => {
        const request = factory.open('atlas-test');
        request.onsuccess = () => {
          resolve(request.result);
        };
      });
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORES.thumbnails, 'readwrite');
        tx.objectStore(STORES.thumbnails).put({ scanId: 's1', atomId: atom(1), data: 'not bytes' });
        tx.oncomplete = () => {
          resolve();
        };
      });
      db.close();

      const error = await rejection(store.listThumbnails('s1'));
      expect(error).toMatchObject({ code: 'corrupt_record' });
      expect(error.message).toMatch(/A saved thumbnail no longer fits its schema/);
    });

    it('refuses to write a thumbnail that is not a WebP image', async () => {
      const store = open();
      await store.saveScan(newScan('s1'));
      const png = { ...newThumbnail(atom(1)), mime: 'image/png' } as unknown as ReturnType<
        typeof newThumbnail
      >;
      expect((await rejection(store.saveThumbnails('s1', [png]))).code).toBe('corrupt_record');
    });
  });

  describe('quota errors', () => {
    const quotaError = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError');

    /** Makes the next `failures` writes to `storeName` fail as a full disk does. */
    function fillDisk(failures: number, storeName: string = STORES.analyses) {
      // eslint-disable-next-line @typescript-eslint/unbound-method -- re-bound to each store with apply()
      const put = IDBObjectStore.prototype.put;
      let left = failures;
      vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
        if (this.name === storeName && left > 0) {
          left--;
          throw quotaError();
        }
        return put.apply(this, args);
      });
    }

    it('makes room by evicting the oldest scan, then saves', async () => {
      const store = open();
      await store.saveScan(newScan('old', { scannedAt: 1 }));
      fillDisk(1);
      const { evicted } = await store.saveScan(newScan('new', { scannedAt: 2 }));
      expect(evicted.map(({ id }) => id)).toEqual(['old']);
      expect((await store.listScans({ page: HOME })).map(({ id }) => id)).toEqual(['new']);
    });

    it('rejects with quota_exceeded, and writes nothing, when there is nothing left to evict', async () => {
      const store = open();
      fillDisk(1);
      const error = await rejection(store.saveScan(newScan('new')));
      expect(error.code).toBe('quota_exceeded');
      expect(error.message).toMatch(/Storage is full/);
      expect(await store.listScans({ page: HOME })).toEqual([]);
      expect(await store.listPages(SHOP)).toEqual([]);
    });

    it('makes room for thumbnails the same way, never evicting their own scan', async () => {
      const store = open();
      await store.saveScan(newScan('old', { scannedAt: 1 }));
      await store.saveScan(newScan('new', { scannedAt: 2 }));
      fillDisk(1, STORES.thumbnails);
      const { saved, evicted } = await store.saveThumbnails('new', [newThumbnail(atom(1))]);
      expect(saved).toEqual([atom(1)]);
      expect(evicted.map(({ id }) => id)).toEqual(['old']);
      expect(await store.listThumbnails('new')).toHaveLength(1);
    });

    it('gives up after a few evictions rather than emptying the history', async () => {
      const store = open();
      for (const [index, id] of ['a', 'b', 'c', 'd', 'e'].entries())
        await store.saveScan(newScan(id, { scannedAt: index }));
      fillDisk(10);
      expect((await rejection(store.saveScan(newScan('new', { scannedAt: 10 })))).code).toBe(
        'quota_exceeded',
      );
      expect((await store.listScans({ page: HOME })).map(({ id }) => id)).toEqual(['e', 'd']);
    });
  });
});

describe('migrations', () => {
  const v1: Migration = {
    version: 1,
    description: 'notes',
    upgrade: (db) => {
      db.createObjectStore('notes', { keyPath: 'id' });
    },
  };
  const v2: Migration = {
    version: 2,
    description: 'notes gain a word count',
    upgrade: (_db, transaction) => {
      const cursor = transaction.objectStore('notes').openCursor();
      cursor.onsuccess = () => {
        const current = cursor.result;
        if (!current) return;
        const note = current.value as { id: string; text: string };
        current.update({ ...note, words: note.text.split(' ').length });
        current.continue();
      };
    },
  };

  function openRaw(
    factory: IDBFactory,
    name: string,
    version: number,
    upgrade: (db: IDBDatabase, tx: IDBTransaction, from: number) => void,
  ) {
    return new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(name, version);
      request.onupgradeneeded = (event) => {
        if (request.transaction) upgrade(request.result, request.transaction, event.oldVersion);
      };
      request.onsuccess = () => {
        resolve(request.result);
      };
      request.onerror = () => {
        reject(request.error ?? new Error('open failed'));
      };
    });
  }

  it('creates every store and index of the shipped schema on a fresh database', async () => {
    const factory = new IDBFactory();
    const store = open(RELAXED, factory);
    await store.usage();
    store.close();
    const db = await openRaw(factory, 'atlas-test', MIGRATIONS.length, () => undefined);
    expect([...db.objectStoreNames].sort()).toEqual([
      'analyses',
      'overrides',
      'pages',
      'scans',
      'thumbnails',
    ]);
    const tx = db.transaction(['scans', 'overrides', 'pages'], 'readonly');
    expect([...tx.objectStore('scans').indexNames].sort()).toEqual(['byOrigin', 'byPage', 'byTime']);
    expect([...tx.objectStore('overrides').indexNames].sort()).toEqual(['byOrigin', 'byPage']);
    expect([...tx.objectStore('pages').indexNames]).toEqual(['byOrigin']);
    db.close();
  });

  it('upgrades a version 1 history to thumbnails and keeps its scans', async () => {
    const factory = new IDBFactory();
    const { scan, analysis } = newScan('s1');
    const [version1] = MIGRATIONS;
    if (!version1) throw new Error('no migrations');
    // A database as the version 1 build left it: its schema, and a scan saved by it.
    const old = await openRaw(factory, 'atlas-test', 1, (db, tx) => {
      version1.upgrade(db, tx);
      tx.objectStore(STORES.pages).put({ key: HOME, origin: SHOP, lastScannedAt: scan.scannedAt });
      tx.objectStore(STORES.scans).put({ ...scan, bytes: 1_000 });
      tx.objectStore(STORES.analyses).put({ scanId: 's1', analysis });
    });
    old.close();

    const store = open(RELAXED, factory);
    expect((await store.listScans({ page: HOME })).map(({ id, bytes }) => [id, bytes])).toEqual([
      ['s1', 1_000],
    ]);
    expect(await store.loadAnalysis('s1')).toEqual(analysis);
    expect(await store.listThumbnails('s1')).toEqual([]);
    await store.saveThumbnails('s1', [newThumbnail(atom(1), 50)]);
    expect((await store.listScans({ page: HOME }))[0]?.bytes).toBe(1_050);
  });

  it('opens a scan engine 0.3.0 saved in a version 1 history, as the first build with a history left it', async () => {
    const factory = new IDBFactory();
    const { scan } = newScan('s1');
    const [version1] = MIGRATIONS;
    if (!version1) throw new Error('no migrations');
    const old = await openRaw(factory, 'atlas-test', 1, (db, tx) => {
      version1.upgrade(db, tx);
      tx.objectStore(STORES.pages).put({ key: HOME, origin: SHOP, lastScannedAt: scan.scannedAt });
      tx.objectStore(STORES.scans).put({ ...scan, engineVersion: '0.3.0', bytes: 1_000 });
      tx.objectStore(STORES.analyses).put({ scanId: 's1', analysis: engine030 });
    });
    old.close();

    const store = open(RELAXED, factory);
    expect((await store.listScans({ page: HOME })).map(({ engineVersion }) => engineVersion)).toEqual([
      '0.3.0',
    ]);
    const analysis = await store.loadAnalysis('s1');
    expect(analysis.engineVersion).toBe('0.3.0');
    expect(analysis.components.length).toBeGreaterThan(0);
    expect(analysis).toEqual(engine030);
  });

  it('runs only the migrations a database has not had, in order, over its existing records', async () => {
    const factory = new IDBFactory();
    const old = await openRaw(factory, 'atlas-test', 1, (db, tx) => {
      v1.upgrade(db, tx);
      tx.objectStore('notes').put({ id: 'n1', text: 'three short words' });
    });
    old.close();

    // The store's code paths open with the migrations given; v1 must not run again.
    const upgrade = vi.fn(v1.upgrade);
    const store = createIndexedDbStore({
      factory,
      name: 'atlas-test',
      retention: RELAXED,
      migrations: [{ ...v1, upgrade }, v2],
    });
    await rejection(store.listOverrides(HOME)); // the test schema has no overrides store
    store.close();

    expect(upgrade).not.toHaveBeenCalled();
    const db = await openRaw(factory, 'atlas-test', 2, () => undefined);
    const note = await new Promise((resolve) => {
      const request = db.transaction('notes').objectStore('notes').get('n1');
      request.onsuccess = () => {
        resolve(request.result);
      };
    });
    expect(note).toEqual({ id: 'n1', text: 'three short words', words: 3 });
    db.close();
  });

  it('says so when the database is newer than this build', async () => {
    const factory = new IDBFactory();
    (await openRaw(factory, 'atlas-test', 9, () => undefined)).close();
    expect((await rejection(open(RELAXED, factory).usage())).code).toBe('version_too_new');
  });

  it('refuses migrations that skip a version', async () => {
    const store = createIndexedDbStore({
      factory: new IDBFactory(),
      name: 'atlas-test',
      retention: RELAXED,
      migrations: [v1, { ...v2, version: 3 }],
    });
    expect((await rejection(store.usage())).message).toMatch(/expected 2/);
  });
});
