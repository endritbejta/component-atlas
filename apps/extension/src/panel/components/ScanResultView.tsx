import {
  InventoryError,
  applyOverrides,
  type Inventory,
  type LoggedOverride,
} from '@component-atlas/inventory';
import type { PageAnalysis } from '@component-atlas/schema';
import { useAtlasStore } from '../history/atlas-store';
import { useEffect, useMemo, useRef } from 'react';
import { PAGE_CHANGED_NOTICE_RATIO } from '../../config';
import type { ScanDraft } from '../history/scan-record';
import type { OverridesController } from '../history/use-overrides';
import { useInventory } from '../inventory/use-inventory';
import { useShortcuts } from '../inventory/use-shortcuts';
import { useComponentEdits } from '../overrides/use-component-edits';
import type { PageClient } from '../page-client';
import { captureAllShortfall } from '../thumbnails/capture-all-report';
import { useThumbnails } from '../thumbnails/use-thumbnails';
import type { ScanTimeline } from '../scan-timeline';
import { usePageChanges } from '../use-page-changes';
import { Button, Notice } from '../ui';
import { ComponentDetailView } from './ComponentDetailView';
import { ExportButtons } from './ExportButtons';
import { InventoryView } from './InventoryView';
import { OverridesBar } from './OverridesBar';
import { SavedScanNotice, type OutlineState } from './SavedScanNotice';
import { ScanSummaryView } from './ScanSummaryView';

/** A scan the inventory can show: the one just made, or a saved one. */
export interface InventorySource {
  scan: ScanDraft;
  analysis: PageAnalysis;
  /** The page to outline instances on; null when the live page cannot show this scan's. */
  page: PageClient | null;
  /** Null for the live scan; for a saved one, whether the live page can outline it. */
  saved: OutlineState | null;
  /** The live scan's save to the history, which its thumbnails wait for; null when it is not saved. */
  persisted: Promise<boolean> | null;
  /** The live scan's User Timing measures, finished once its inventory has painted; null for a saved one. */
  timeline: ScanTimeline | null;
}

interface ScanResultViewProps {
  source: InventorySource;
  /** The page's override log: applied to every scan of it, editable on the live one. */
  overrides: OverridesController;
  pageGone: boolean;
  onRescan: () => void;
  onBackToLive?: (() => void) | undefined;
}

/**
 * A scan's inventory with the user's overrides applied: its summary, page
 * notices, the overrides bar, and the list or one component's detail.
 */
export function ScanResultView({ source, overrides, pageGone, onRescan, onBackToLive }: ScanResultViewProps) {
  const { analysis, page, saved, scan, persisted, timeline } = source;
  useEffect(() => {
    timeline?.rendered();
  }, [timeline]);
  const readOnly = saved !== null;
  const { inventory, failure } = useMemo(() => applyLog(analysis, overrides.log), [analysis, overrides.log]);
  const store = useAtlasStore();
  const thumbnails = useThumbnails({
    store,
    scanId: scan.id,
    entries: inventory.entries,
    atoms: inventory.atoms,
    page,
    capture: !readOnly,
    pageGone,
    saved: persisted,
  });
  const edits = useComponentEdits(inventory, overrides);
  const searchRef = useRef<HTMLInputElement>(null);
  const {
    state,
    dispatch,
    listing,
    visible,
    inventory: listed,
    openComponent,
    cursorComponent,
    highlightError,
  } = useInventory(inventory.entries, page);
  const change = usePageChanges(page);
  useShortcuts({
    dispatch,
    searchRef,
    visibleCount: visible.length,
    cursorComponent: cursorComponent?.component.id,
    detailOpen: openComponent !== undefined,
  });
  const hiddenCount = listed.filter(({ marks }) => marks.hidden).length;
  const { captureAllReport } = thumbnails.state;
  const shortfall = captureAllReport && captureAllShortfall(captureAllReport);

  return (
    <>
      <ScanSummaryView analysis={analysis} scan={scan} />
      {saved !== null && (
        <SavedScanNotice
          scannedAt={scan.scannedAt}
          outlines={saved}
          onRescan={onRescan}
          onBackToLive={onBackToLive}
        />
      )}
      {saved === null && pageGone && (
        <Notice tone="warning" role="status" testId="page-gone">
          The page navigated or reloaded, so highlights are off.{' '}
          <Button variant="link" onClick={onRescan}>
            Scan again
          </Button>
        </Notice>
      )}
      {saved === null && !pageGone && change && change.mutatedRatio >= PAGE_CHANGED_NOTICE_RATIO && (
        <Notice tone="info" role="status" testId="page-changed">
          {Math.round(change.mutatedRatio * 100)}% of the page changed since the scan.{' '}
          <Button variant="link" onClick={onRescan}>
            Rescan
          </Button>
        </Notice>
      )}
      {highlightError && !pageGone && (
        <Notice tone="error" role="status">
          Highlighting failed: {highlightError}
        </Notice>
      )}
      {failure && (
        <Notice tone="error" role="alert" testId="overrides-failed">
          Your overrides could not be applied to this scan, so it is shown without them: {failure}
        </Notice>
      )}
      {shortfall && (
        <Notice tone="warning" role="status" testId="capture-all-shortfall">
          {shortfall}
        </Notice>
      )}
      {thumbnails.state.storageNote && (
        <Notice tone="warning" role="status" testId="thumbnail-storage">
          Thumbnails: {thumbnails.state.storageNote}
        </Notice>
      )}
      <OverridesBar inventory={inventory} overrides={overrides} readOnly={readOnly} />
      {openComponent ? (
        <ComponentDetailView
          entry={openComponent}
          atoms={inventory.atoms}
          page={page}
          pageVersion={change?.mutatedNodes ?? 0}
          selectedVariant={state.variant}
          onSelectVariant={(variant) => {
            dispatch({ type: 'selectVariant', variant });
          }}
          onBack={() => {
            dispatch({ type: 'close' });
          }}
          edits={readOnly ? null : edits}
          others={listed.filter(({ component }) => component.id !== openComponent.component.id)}
          thumbnails={thumbnails}
        />
      ) : (
        <InventoryView
          state={state}
          dispatch={dispatch}
          listing={listing}
          total={state.showHidden ? listed.length : listed.length - hiddenCount}
          hiddenCount={hiddenCount}
          searchRef={searchRef}
          thumbnails={thumbnails}
          actions={<ExportButtons inventory={inventory} scan={scan} thumbnails={thumbnails.lookup} />}
        />
      )}
    </>
  );
}

/**
 * The log applied to the analysis. An analysis that breaks its own invariants
 * (a stored one, say) cannot take overrides: it is shown as the engine left
 * it, which needs none of the invariants, and the panel says why.
 */
function applyLog(
  analysis: PageAnalysis,
  log: readonly LoggedOverride[],
): { inventory: Inventory; failure: string | null } {
  try {
    return { inventory: applyOverrides(analysis, log), failure: null };
  } catch (error) {
    if (!(error instanceof InventoryError)) throw error;
    return { inventory: applyOverrides(analysis, []), failure: error.message };
  }
}
