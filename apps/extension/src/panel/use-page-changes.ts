import type { PageChange } from '@component-atlas/schema';
import { useEffect, useState } from 'react';
import type { PageClient } from './page-client';

/**
 * The latest report of how much of the page changed since the scan, or null
 * while it is unchanged, or while there is no live page to watch.
 */
export function usePageChanges(page: PageClient | null): PageChange | null {
  const [change, setChange] = useState<PageChange | null>(null);
  useEffect(() => {
    if (!page) return;
    const controller = new AbortController();
    // The subscription only ever ends in an error: `cancelled` from the cleanup below,
    // `internal` when the page goes away (shown by the page-gone notice instead), or
    // `stale_scan` once a newer scan replaced this component anyway.
    page.watchChanges(setChange, controller.signal).catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, [page]);
  return change;
}
