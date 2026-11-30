import type { PageAnalysis } from '@component-atlas/schema';
import type { AtlasStore } from '@component-atlas/storage';
import { useEffect, useState } from 'react';
import { storageMessage } from './storage-message';

export type SavedScanState =
  | { readonly status: 'none' }
  | { readonly status: 'loading'; readonly scanId: string }
  | { readonly status: 'ready'; readonly scanId: string; readonly analysis: PageAnalysis }
  | { readonly status: 'failed'; readonly scanId: string; readonly message: string };

/** The analysis of the saved scan `scanId` (null: none opened), loaded from the store. */
export function useSavedScan(store: AtlasStore, scanId: string | null): SavedScanState {
  const [state, setState] = useState<SavedScanState>({ status: 'none' });

  useEffect(() => {
    if (scanId === null) return;
    let current = true;
    store.loadAnalysis(scanId).then(
      (analysis) => {
        if (current) setState({ status: 'ready', scanId, analysis });
      },
      (error: unknown) => {
        if (current) setState({ status: 'failed', scanId, message: storageMessage(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [store, scanId]);

  if (scanId === null) return { status: 'none' };
  return 'scanId' in state && state.scanId === scanId ? state : { status: 'loading', scanId };
}
