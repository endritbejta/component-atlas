import { useRef } from 'react';
import { PAGE_CHANGED_NOTICE_RATIO } from '../../config';
import { useInventory } from '../inventory/use-inventory';
import { useShortcuts } from '../inventory/use-shortcuts';
import { usePageChanges } from '../use-page-changes';
import type { ScanOutcome } from '../use-scan';
import { AtomDetailView } from './AtomDetailView';
import { InventoryView } from './InventoryView';
import { ScanSummaryView } from './ScanSummaryView';

interface ScanResultViewProps {
  outcome: ScanOutcome;
  pageGone: boolean;
  onRescan: () => void;
}

/** A finished scan: its summary, page notices, and the inventory or one atom's detail. */
export function ScanResultView({ outcome, pageGone, onRescan }: ScanResultViewProps) {
  const { analysis, page } = outcome;
  const searchRef = useRef<HTMLInputElement>(null);
  const { state, dispatch, visible, inventory, openAtom, cursorAtom, highlightError } = useInventory(
    analysis.atoms,
    page,
  );
  const change = usePageChanges(page);
  useShortcuts({
    dispatch,
    searchRef,
    visibleCount: visible.length,
    cursorAtom: cursorAtom?.atom.id,
    detailOpen: openAtom !== undefined,
  });

  return (
    <>
      <ScanSummaryView outcome={outcome} />
      {pageGone ? (
        <p className="notice" role="status" data-testid="page-gone">
          The page navigated or reloaded, so highlights are off.{' '}
          <button type="button" className="link" onClick={onRescan}>
            Scan again
          </button>
        </p>
      ) : (
        change &&
        change.mutatedRatio >= PAGE_CHANGED_NOTICE_RATIO && (
          <p className="notice" role="status" data-testid="page-changed">
            {Math.round(change.mutatedRatio * 100)}% of the page changed since the scan.{' '}
            <button type="button" className="link" onClick={onRescan}>
              Rescan
            </button>
          </p>
        )
      )}
      {highlightError && !pageGone && (
        <p className="notice" role="status">
          Highlighting failed: {highlightError}
        </p>
      )}
      {openAtom ? (
        <AtomDetailView
          entry={openAtom}
          page={page}
          pageVersion={change?.mutatedNodes ?? 0}
          onBack={() => {
            dispatch({ type: 'close' });
          }}
        />
      ) : (
        <InventoryView
          state={state}
          dispatch={dispatch}
          visible={visible}
          total={inventory.length}
          searchRef={searchRef}
        />
      )}
    </>
  );
}
