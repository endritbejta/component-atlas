import type { PageAnalysis, PageRecord, ScanRecord } from '@component-atlas/schema';
import type { AtlasStore, PageIdentity } from '@component-atlas/storage';
import { useCallback, useEffect, useState } from 'react';
import { SaveTracker } from './save-tracker';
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
  /** Resolves true once `save` has stored the scan, false if it could not; the same promise per scan. */
  readonly whenSaved: (scanId: string) => Promise<boolean>;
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
  const [saves] = useState(() => new SaveTracker());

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

  /** Runs a change, then re-reads the lists; a failure is kept for the panel to show. Resolves whether it worked. */
  const change = useCallback(async (run: () => Promise<unknown>): Promise<boolean> => {
    try {
      await run();
      setError(null);
      return true;
    } catch (failure) {
      setError(storageMessage(failure));
      return false;
    } finally {
      setVersion((previous) => previous + 1);
    }
  }, []);

  const save = useCallback(
    async (scan: ScanDraft, analysis: PageAnalysis) => {
      saves.settle(scan.id, await change(() => store.saveScan({ scan, analysis })));
    },
    [store, change, saves],
  );
  const whenSaved = useCallback((scanId: string) => saves.whenSaved(scanId), [saves]);
  const remove = useCallback(
    async (scanId: string) => {
      await change(() => store.deleteScan(scanId));
    },
    [store, change],
  );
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
    whenSaved,
    remove,
    clearSite,
  };
}
