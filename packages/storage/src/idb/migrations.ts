/**
 * The database schema, as the migrations that build it. Each runs once, in
 * order, inside the upgrade transaction, when a database older than its
 * version opens. A change to stores or indexes, or to a stored record's shape
 * (an engine release that changes PageAnalysis, say), is a new migration at
 * the end; shipped migrations never change.
 */
export interface Migration {
  readonly version: number;
  readonly description: string;
  readonly upgrade: (db: IDBDatabase, transaction: IDBTransaction) => void;
}

export const STORES = {
  pages: 'pages',
  scans: 'scans',
  analyses: 'analyses',
  overrides: 'overrides',
  thumbnails: 'thumbnails',
} as const;

export const INDEXES = {
  /** pages, scans, overrides: a site's records. */
  byOrigin: 'byOrigin',
  /** scans: [pageKey, scannedAt]; overrides: [pageKey, seq]. */
  byPage: 'byPage',
  /** scans: scannedAt, for evicting the oldest. */
  byTime: 'byTime',
} as const;

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    description: 'pages, scans, their analyses, and override logs',
    upgrade: (db) => {
      const pages = db.createObjectStore(STORES.pages, { keyPath: 'key' });
      pages.createIndex(INDEXES.byOrigin, 'origin');

      const scans = db.createObjectStore(STORES.scans, { keyPath: 'id' });
      scans.createIndex(INDEXES.byPage, ['pageKey', 'scannedAt']);
      scans.createIndex(INDEXES.byOrigin, ['origin', 'scannedAt']);
      scans.createIndex(INDEXES.byTime, 'scannedAt');

      // Analyses are large, so they live apart: listing history never loads one.
      db.createObjectStore(STORES.analyses, { keyPath: 'scanId' });

      const overrides = db.createObjectStore(STORES.overrides, { keyPath: 'id' });
      overrides.createIndex(INDEXES.byPage, ['pageKey', 'seq']);
      overrides.createIndex(INDEXES.byOrigin, 'origin');
    },
  },
  {
    version: 2,
    description: 'thumbnails, keyed by [scanId, atomId]',
    upgrade: (db) => {
      // Keyed by scan first, so a scan's thumbnails are one key range: listing
      // and deleting them needs no index, and existing scans need no change.
      db.createObjectStore(STORES.thumbnails, { keyPath: ['scanId', 'atomId'] });
    },
  },
];
