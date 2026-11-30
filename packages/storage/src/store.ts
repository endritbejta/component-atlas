import type { Override, OverrideRecord, PageAnalysis, PageRecord, ScanRecord } from '@component-atlas/schema';

/**
 * The extension's local history: scans of pages, their analyses, and the
 * user's override log per page. The panel depends on this interface only, so
 * a server-backed implementation (the platform track) can replace IndexedDB
 * without the panel changing. Every method rejects with a StorageError.
 */
export interface AtlasStore {
  /** Saves a scan and its analysis, then evicts what the retention policy no longer keeps. */
  saveScan(scan: NewScan): Promise<SavedScan>;
  /** A page's or a site's scans, newest first. */
  listScans(scope: HistoryScope): Promise<ScanRecord[]>;
  /** A site's pages, most recently scanned first. */
  listPages(origin: string): Promise<PageRecord[]>;
  /** @throws StorageError `not_found` once the scan has been deleted or evicted */
  loadAnalysis(scanId: string): Promise<PageAnalysis>;
  /** Deletes a scan and its analysis; the page's overrides stay. */
  deleteScan(scanId: string): Promise<void>;
  /** Deletes everything stored for a site: pages, scans, analyses and overrides. */
  clearSite(origin: string): Promise<void>;
  /** A page's override log, in the order it was made. */
  listOverrides(pageKey: string): Promise<OverrideRecord[]>;
  /** Appends to a page's override log. */
  addOverride(entry: NewOverride): Promise<OverrideRecord>;
  removeOverride(id: string): Promise<void>;
  usage(): Promise<StorageUsage>;
  close(): void;
}

/** A scan as the panel hands it over: the store measures it. */
export interface NewScan {
  readonly scan: Omit<ScanRecord, 'bytes'>;
  readonly analysis: PageAnalysis;
}

export interface SavedScan {
  readonly scan: ScanRecord;
  /** Scans retention removed to make room, oldest first; possibly of other pages. */
  readonly evicted: readonly ScanRecord[];
}

export type HistoryScope = { readonly page: string } | { readonly site: string };

export interface NewOverride {
  readonly pageKey: string;
  readonly origin: string;
  readonly override: Override;
}

export interface StorageUsage {
  readonly scans: number;
  /** What retention counts: the UTF-8 size of every scan and its analysis. */
  readonly bytes: number;
}
