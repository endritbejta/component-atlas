import {
  analysisRecordSchema,
  overrideRecordSchema,
  pageRecordSchema,
  scanRecordSchema,
  type OverrideRecord,
  type PageAnalysis,
  type PageRecord,
  type ScanRecord,
} from '@component-atlas/schema';
import type { z } from 'zod';
import { StorageError, toStorageError } from '../errors';
import { planEviction, type RetentionPolicy } from '../retention';
import type { AtlasStore, HistoryScope, NewOverride, NewScan, SavedScan, StorageUsage } from '../store';
import { openDatabase } from './database';
import { INDEXES, MIGRATIONS, STORES, type Migration } from './migrations';
import { requestResult, runTransaction } from './request';

export interface IndexedDbStoreOptions {
  /** `indexedDB` in the extension; `fake-indexeddb` in tests. */
  readonly factory: IDBFactory;
  readonly name: string;
  readonly retention: RetentionPolicy;
  /** Tests run other schemas; the extension uses the shipped ones. */
  readonly migrations?: readonly Migration[];
  readonly now?: () => number;
  readonly newId?: () => string;
}

/**
 * A full disk evicts this many of the oldest scans, one at a time, before a
 * save gives up with `quota_exceeded`: enough to make room for one scan when
 * scans are of a size, without emptying the history behind the user's back.
 */
const QUOTA_EVICTIONS = 3;

const ALL_STORES = Object.values(STORES);
const SCAN_STORES = [STORES.pages, STORES.scans, STORES.analyses, STORES.overrides];

/** Every key of a compound index whose first part is `first`. */
const startingWith = (first: string) => IDBKeyRange.bound([first, -Infinity], [first, Infinity]);

const byteLength = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;

export function createIndexedDbStore(options: IndexedDbStoreOptions): AtlasStore {
  return new IndexedDbStore(options);
}

class IndexedDbStore implements AtlasStore {
  readonly #options: IndexedDbStoreOptions;
  #db: Promise<IDBDatabase> | null = null;

  constructor(options: IndexedDbStoreOptions) {
    this.#options = options;
  }

  async saveScan({ scan, analysis }: NewScan): Promise<SavedScan> {
    const { retention } = this.#options;
    const bytes = byteLength(scan) + byteLength({ scanId: scan.id, analysis });
    if (bytes > retention.maxTotalBytes) {
      throw new StorageError(
        'too_large',
        `This scan needs ${bytes} bytes, more than the ${retention.maxTotalBytes} the history may use.`,
      );
    }
    const record = parseForWrite(scanRecordSchema, { ...scan, bytes }, 'scan');

    const freed: ScanRecord[] = [];
    for (;;) {
      try {
        const evicted = await this.#transaction(SCAN_STORES, 'readwrite', 'save the scan', (tx) =>
          this.#writeScan(tx, record, analysis),
        );
        return { scan: record, evicted: [...freed, ...evicted] };
      } catch (error) {
        // A full disk: make room by evicting the oldest scans, as retention would, then try again.
        if (
          !(error instanceof StorageError) ||
          error.code !== 'quota_exceeded' ||
          freed.length >= QUOTA_EVICTIONS
        )
          throw error;
        const oldest = await this.#transaction(SCAN_STORES, 'readwrite', 'make room', (tx) =>
          this.#evictOldest(tx, record.id),
        );
        if (!oldest) throw error;
        freed.push(oldest);
      }
    }
  }

  listScans(scope: HistoryScope): Promise<ScanRecord[]> {
    return this.#transaction([STORES.scans], 'readonly', 'read the history', async (tx) => {
      const scans = tx.objectStore(STORES.scans);
      const [index, key] = 'page' in scope ? [INDEXES.byPage, scope.page] : [INDEXES.byOrigin, scope.site];
      const values = await requestResult(scans.index(index).getAll(startingWith(key)));
      return values.map((value) => parseStored(scanRecordSchema, value, 'A saved scan')).reverse();
    });
  }

  listPages(origin: string): Promise<PageRecord[]> {
    return this.#transaction([STORES.pages], 'readonly', 'read the history', async (tx) => {
      const values = await requestResult(tx.objectStore(STORES.pages).index(INDEXES.byOrigin).getAll(origin));
      return values
        .map((value) => parseStored(pageRecordSchema, value, 'A saved page'))
        .sort((a, b) => b.lastScannedAt - a.lastScannedAt);
    });
  }

  loadAnalysis(scanId: string): Promise<PageAnalysis> {
    return this.#transaction([STORES.analyses], 'readonly', 'open the scan', async (tx) => {
      const value: unknown = await requestResult(tx.objectStore(STORES.analyses).get(scanId));
      if (value === undefined) throw new StorageError('not_found', 'That scan is no longer saved.');
      return parseStored(analysisRecordSchema, value, 'The saved analysis').analysis;
    });
  }

  deleteScan(scanId: string): Promise<void> {
    return this.#transaction(SCAN_STORES, 'readwrite', 'delete the scan', async (tx) => {
      const value: unknown = await requestResult(tx.objectStore(STORES.scans).get(scanId));
      if (value === undefined) return;
      const scan = parseStored(scanRecordSchema, value, 'A saved scan');
      await this.#deleteScans(tx, [scan]);
    });
  }

  clearSite(origin: string): Promise<void> {
    return this.#transaction(ALL_STORES, 'readwrite', 'clear the site', async (tx) => {
      const scans = tx.objectStore(STORES.scans);
      const scanIds = await requestResult(scans.index(INDEXES.byOrigin).getAllKeys(startingWith(origin)));
      const pageKeys = await requestResult(
        tx.objectStore(STORES.pages).index(INDEXES.byOrigin).getAllKeys(origin),
      );
      const overrideIds = await requestResult(
        tx.objectStore(STORES.overrides).index(INDEXES.byOrigin).getAllKeys(origin),
      );
      await Promise.all([
        ...scanIds.map((id) => requestResult(scans.delete(id))),
        ...scanIds.map((id) => requestResult(tx.objectStore(STORES.analyses).delete(id))),
        ...pageKeys.map((key) => requestResult(tx.objectStore(STORES.pages).delete(key))),
        ...overrideIds.map((id) => requestResult(tx.objectStore(STORES.overrides).delete(id))),
      ]);
    });
  }

  listOverrides(pageKey: string): Promise<OverrideRecord[]> {
    return this.#transaction([STORES.overrides], 'readonly', 'read the overrides', (tx) =>
      this.#overridesOf(tx, pageKey),
    );
  }

  addOverride({ pageKey, origin, override }: NewOverride): Promise<OverrideRecord> {
    const { now = Date.now, newId = () => crypto.randomUUID() } = this.#options;
    return this.#transaction(
      [STORES.pages, STORES.overrides],
      'readwrite',
      'save the override',
      async (tx) => {
        const log = await this.#overridesOf(tx, pageKey);
        const createdAt = now();
        const record = parseForWrite(
          overrideRecordSchema,
          { id: newId(), pageKey, origin, seq: (log.at(-1)?.seq ?? -1) + 1, createdAt, override },
          'override',
        );
        const pages = tx.objectStore(STORES.pages);
        if ((await requestResult(pages.getKey(pageKey))) === undefined)
          await requestResult(
            pages.put({ key: pageKey, origin, lastScannedAt: createdAt } satisfies PageRecord),
          );
        await requestResult(tx.objectStore(STORES.overrides).put(record));
        return record;
      },
    );
  }

  removeOverride(id: string): Promise<void> {
    return this.#transaction(SCAN_STORES, 'readwrite', 'remove the override', async (tx) => {
      const overrides = tx.objectStore(STORES.overrides);
      const value: unknown = await requestResult(overrides.get(id));
      if (value === undefined) return;
      const record = parseStored(overrideRecordSchema, value, 'A saved override');
      await requestResult(overrides.delete(id));
      await this.#prunePages(tx, [record.pageKey]);
    });
  }

  usage(): Promise<StorageUsage> {
    return this.#transaction([STORES.scans], 'readonly', 'measure the history', async (tx) => {
      const scans = await this.#allScans(tx);
      return { scans: scans.length, bytes: scans.reduce((total, scan) => total + scan.bytes, 0) };
    });
  }

  close(): void {
    const db = this.#db;
    this.#db = null;
    db?.then((open) => {
      open.close();
    }).catch(() => undefined); // never opened: nothing to close
  }

  // --- Transaction bodies: they await only requests on `tx` ----------------------

  async #writeScan(tx: IDBTransaction, record: ScanRecord, analysis: PageAnalysis): Promise<ScanRecord[]> {
    const pages = tx.objectStore(STORES.pages);
    const existing: unknown = await requestResult(pages.get(record.pageKey));
    const lastScannedAt = Math.max(
      record.scannedAt,
      existing === undefined ? 0 : parseStored(pageRecordSchema, existing, 'A saved page').lastScannedAt,
    );
    await requestResult(
      pages.put({ key: record.pageKey, origin: record.origin, lastScannedAt } satisfies PageRecord),
    );
    await requestResult(tx.objectStore(STORES.scans).put(record));
    await requestResult(tx.objectStore(STORES.analyses).put({ scanId: record.id, analysis }));

    const evicted = planEviction(await this.#allScans(tx), this.#options.retention, record.id);
    await this.#deleteScans(tx, evicted);
    return evicted;
  }

  async #evictOldest(tx: IDBTransaction, keep: string): Promise<ScanRecord | null> {
    const values = await requestResult(tx.objectStore(STORES.scans).index(INDEXES.byTime).getAll());
    const oldest = values
      .map((value) => parseStored(scanRecordSchema, value, 'A saved scan'))
      .find(({ id }) => id !== keep);
    if (!oldest) return null;
    await this.#deleteScans(tx, [oldest]);
    return oldest;
  }

  async #deleteScans(tx: IDBTransaction, scans: readonly ScanRecord[]): Promise<void> {
    await Promise.all(
      scans.flatMap(({ id }) => [
        requestResult(tx.objectStore(STORES.scans).delete(id)),
        requestResult(tx.objectStore(STORES.analyses).delete(id)),
      ]),
    );
    await this.#prunePages(tx, [...new Set(scans.map(({ pageKey }) => pageKey))]);
  }

  /** A page with no scans and no overrides left has nothing to show: its record goes too. */
  async #prunePages(tx: IDBTransaction, pageKeys: readonly string[]): Promise<void> {
    for (const pageKey of pageKeys) {
      const [scans, overrides] = await Promise.all([
        requestResult(tx.objectStore(STORES.scans).index(INDEXES.byPage).count(startingWith(pageKey))),
        requestResult(tx.objectStore(STORES.overrides).index(INDEXES.byPage).count(startingWith(pageKey))),
      ]);
      if (scans === 0 && overrides === 0) await requestResult(tx.objectStore(STORES.pages).delete(pageKey));
    }
  }

  async #allScans(tx: IDBTransaction): Promise<ScanRecord[]> {
    const values = await requestResult(tx.objectStore(STORES.scans).getAll());
    return values.map((value) => parseStored(scanRecordSchema, value, 'A saved scan'));
  }

  async #overridesOf(tx: IDBTransaction, pageKey: string): Promise<OverrideRecord[]> {
    const values = await requestResult(
      tx.objectStore(STORES.overrides).index(INDEXES.byPage).getAll(startingWith(pageKey)),
    );
    return values.map((value) => parseStored(overrideRecordSchema, value, 'A saved override'));
  }

  // --- Plumbing --------------------------------------------------------------------

  async #transaction<T>(
    stores: readonly string[],
    mode: IDBTransactionMode,
    doing: string,
    body: (tx: IDBTransaction) => Promise<T>,
  ): Promise<T> {
    try {
      return await runTransaction(await this.#open(), stores, mode, body);
    } catch (error) {
      throw toStorageError(error, doing);
    }
  }

  #open(): Promise<IDBDatabase> {
    const { factory, name, migrations = MIGRATIONS } = this.#options;
    this.#db ??= openDatabase(factory, name, migrations).catch((error: unknown) => {
      this.#db = null; // the next call tries again: the other panel may have closed by then
      throw error;
    });
    return this.#db;
  }
}

/** A record read back, checked against its schema. @throws StorageError `corrupt_record` */
function parseStored<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
  what: string,
): z.infer<Schema> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new StorageError(
    'corrupt_record',
    `${what} no longer fits its schema (${issue?.path.join('.') ?? ''}: ${issue?.message ?? 'invalid'}).`,
  );
}

/** A record about to be written, checked: a bug upstream must not reach the database. */
function parseForWrite<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
  what: string,
): z.infer<Schema> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new StorageError('corrupt_record', `Refusing to save an invalid ${what}: ${result.error.message}`);
}
