// Local history: pages, scans, their analyses and thumbnails, and the user's override logs.
// `AtlasStore` is the interface the panel uses; IndexedDB backs it in the
// extension. DOM-free (IndexedDB is in workers too) and Node-free.
export { StorageError, isStorageError, type StorageErrorCode } from './errors';
export { createIndexedDbStore, type IndexedDbStoreOptions } from './idb/indexeddb-store';
export { MIGRATIONS, type Migration } from './idb/migrations';
export { pageIdentity, type PageIdentity } from './page-identity';
export { planEviction, type RetainedScan, type RetentionPolicy } from './retention';
export type {
  AtlasStore,
  HistoryScope,
  NewOverride,
  NewScan,
  NewThumbnail,
  SavedScan,
  SavedThumbnails,
  StorageUsage,
} from './store';
