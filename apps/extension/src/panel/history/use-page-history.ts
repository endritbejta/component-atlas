import type { PageAnalysis, PageRecord, ScanRecord } from '@component-atlas/schema';
import type { AtlasStore, PageIdentity } from '@component-atlas/storage';
import { useCallback, useEffect, useState } from 'react';
import type { ScanDraft } from './scan-record';
import { storageMessage } from './storage-message';

export interface PageHistory {
  /** The page's saved scans, newest first. */
  readonly pageScans: readonly ScanRecord[];
  /** Every saved scan of the page's site, newest first. */
  readonly siteScans: readonly ScanRecord[];
  /** The site's pages, most recently scanned first. */
  readonly sitePages: readonly PageRecord[];
  /** True once the lists for the current page have loaded. */
  readonly loaded: boolean;
  /** The last failure to read or write the history, in words: a full disk, say. */
  readonly error: string | null;
  readonly save: (scan: ScanDraft, analysis: PageAnalysis) => Promise<void>;
  readonly remove: (scanId: string) => Promise<void>;
  /** Deletes every scan and override of the current page's site. */
  readonly clearSite: () => Promise<void>;
}

interface Lists {
  readonly pageKey: string;
  readonly pageScans: ScanRecord[];
  readonly siteScans: ScanRecord[];
  readonly sitePages: PageRecord[];
}

/** The saved scans of `page` and its site, re-read after every change made through it. */
export function usePageHistory(store: AtlasStore, page: PageIdentity | null): PageHistory {
  const pageKey = page?.key ?? null;
  const origin = page?.origin ?? null;
  const [lists, setLists] = useState<Lists | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (pageKey === null || origin === null) return;
    let current = true;
    Promise.all([
      store.listScans({ page: pageKey }),
      store.listScans({ site: origin }),
      store.listPages(origin),
    ]).then(
      ([pageScans, siteScans, sitePages]) => {
        if (current) setLists({ pageKey, pageScans, siteScans, sitePages });
      },
      (failure: unknown) => {
        if (current) setError(storageMessage(failure));
      },
    );
    return () => {
      current = false;
    };
  }, [store, pageKey, origin, version]);

  /** Runs a change, then re-reads the lists; a failure is kept for the panel to show. */
  const change = useCallback(async (run: () => Promise<unknown>) => {
    try {
      await run();
      setError(null);
    } catch (failure) {
      setError(storageMessage(failure));
    } finally {
      setVersion((previous) => previous + 1);
    }
  }, []);

  const save = useCallback(
    (scan: ScanDraft, analysis: PageAnalysis) => change(() => store.saveScan({ scan, analysis })),
    [store, change],
  );
  const remove = useCallback((scanId: string) => change(() => store.deleteScan(scanId)), [store, change]);
  const clearSite = useCallback(async () => {
    if (origin !== null) await change(() => store.clearSite(origin));
  }, [store, origin, change]);

  const current = lists !== null && lists.pageKey === pageKey ? lists : null;
  return {
    pageScans: current?.pageScans ?? [],
    siteScans: current?.siteScans ?? [],
    sitePages: current?.sitePages ?? [],
    loaded: current !== null,
    error,
    save,
    remove,
    clearSite,
  };
}
