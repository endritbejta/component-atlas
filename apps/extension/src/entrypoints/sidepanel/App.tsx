import type { PageIdentity } from '@component-atlas/storage';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { HistoryView } from '../../panel/components/HistoryView';
import type { OutlineState } from '../../panel/components/SavedScanNotice';
import { ScanFailureView } from '../../panel/components/ScanFailureView';
import { ScanProgressView } from '../../panel/components/ScanProgressView';
import { ScanResultView, type InventorySource } from '../../panel/components/ScanResultView';
import { useAtlasStore } from '../../panel/history/atlas-store';
import { currentPage } from '../../panel/history/current-page';
import { useOverrides } from '../../panel/history/use-overrides';
import { usePageHistory } from '../../panel/history/use-page-history';
import { useSavedScan } from '../../panel/history/use-saved-scan';
import { useScan, type ScanOutcome } from '../../panel/use-scan';

type Pane = 'inventory' | 'history';

/**
 * Which scan the inventory shows. `auto`, until the user picks or scans: the
 * latest saved scan of the page, so a panel reopened on a page it scanned
 * before shows what it found.
 */
type Selection = { kind: 'auto' } | { kind: 'live' } | { kind: 'saved'; scanId: string };

export function App() {
  const store = useAtlasStore();
  const { state, start, cancel } = useScan();
  const [deep, setDeep] = useState(false);
  const [redactText, setRedactText] = useState(false);
  const [pane, setPane] = useState<Pane>('inventory');
  const [selection, setSelection] = useState<Selection>({ kind: 'auto' });
  const scanning = state.status === 'scanning';
  const live = state.status === 'done' ? state.outcome : null;

  const tabPage = useTabPage();
  const page = usePageOf(live, tabPage);
  const history = usePageHistory(store, page);
  const { whenSaved } = history;
  const overrides = useOverrides(store, page);

  // A saved scan shows while it is in the page's history: deleted or evicted, the live one is back.
  const wanted =
    selection.kind === 'saved'
      ? selection.scanId
      : selection.kind === 'auto' && state.status === 'idle'
        ? (history.pageScans[0]?.id ?? null)
        : null;
  const openedRecord = history.pageScans.find(({ id }) => id === wanted);
  const opened = openedRecord?.id ?? null;
  const savedScan = useSavedScan(store, opened);

  const showLive = useCallback(() => {
    setSelection({ kind: 'live' });
  }, []);
  const scan = useCallback(() => {
    showLive();
    setPane('inventory');
    void start({ deep, redactText });
  }, [start, deep, redactText, showLive]);

  // Every finished scan goes to the history. Saving is idempotent (keyed by scan id).
  const save = history.save;
  useEffect(() => {
    if (live?.saveable) void save(live.record, live.analysis);
  }, [live, save]);

  const source = useMemo((): InventorySource | null => {
    if (opened === null) {
      return (
        live && {
          scan: live.record,
          analysis: live.analysis,
          page: live.page,
          saved: null,
          persisted: live.saveable ? whenSaved(live.record.id) : null,
          timeline: live.timeline,
        }
      );
    }
    if (savedScan.status !== 'ready' || !openedRecord) return null;
    const outlines = outlineState(openedRecord.snapshotHash, live, state.status === 'done' && state.pageGone);
    return {
      scan: openedRecord,
      analysis: savedScan.analysis,
      page: outlines === 'live' && live ? live.page : null,
      saved: outlines,
      persisted: null,
      timeline: null,
    };
  }, [opened, live, savedScan, openedRecord, state, whenSaved]);

  return (
    <div className="app">
      <header className="toolbar">
        <h1>Component Atlas</h1>
        <fieldset className="options" disabled={scanning}>
          <label title="Scroll through the page first, so lazy content renders">
            <input
              type="checkbox"
              checked={deep}
              onChange={(event) => {
                setDeep(event.target.checked);
              }}
            />
            Deep
          </label>
          <label title="Leave text samples out of the snapshot">
            <input
              type="checkbox"
              checked={redactText}
              onChange={(event) => {
                setRedactText(event.target.checked);
              }}
            />
            No text
          </label>
        </fieldset>
        <button
          type="button"
          className={`toggle${pane === 'history' ? ' on' : ''}`}
          aria-pressed={pane === 'history'}
          data-testid="history-toggle"
          title="Saved scans of this page and site"
          onClick={() => {
            setPane(pane === 'history' ? 'inventory' : 'history');
          }}
        >
          History{history.pageScans.length > 0 && ` ${history.pageScans.length}`}
        </button>
        {scanning ? (
          <button type="button" className="secondary" onClick={cancel}>
            Cancel
          </button>
        ) : (
          <button type="button" onClick={scan}>
            Scan page
          </button>
        )}
      </header>
      {history.error && pane === 'inventory' && (
        <p className="notice" role="alert" data-testid="storage-error">
          History: {history.error}
        </p>
      )}
      {pane === 'history' ? (
        <HistoryView
          page={page}
          history={history}
          shownScanId={opened ?? live?.record.id ?? null}
          onOpen={(scanId) => {
            setSelection(scanId === live?.record.id ? { kind: 'live' } : { kind: 'saved', scanId });
            setPane('inventory');
          }}
        />
      ) : (
        <>
          {scanning && <ScanProgressView step={state.step} />}
          {state.status === 'failed' && opened === null && <ScanFailureView failure={state.failure} />}
          {savedScan.status === 'failed' && (
            <p className="notice" role="alert" data-testid="saved-scan-error">
              {savedScan.message}
            </p>
          )}
          {!scanning && source && (
            // Keyed by scan: another scan starts the inventory over (cursor, pins, search).
            <ScanResultView
              key={source.scan.id}
              source={source}
              overrides={overrides}
              pageGone={state.status === 'done' && state.pageGone}
              onRescan={scan}
              onBackToLive={opened !== null && live ? showLive : undefined}
            />
          )}
        </>
      )}
    </div>
  );
}

/** The target tab's page, read once when the panel opens: what the history shows before any scan. */
function useTabPage(): PageIdentity | null {
  const [page, setPage] = useState<PageIdentity | null>(null);
  useEffect(() => {
    let current = true;
    void currentPage().then((found) => {
      if (current) setPage(found);
    });
    return () => {
      current = false;
    };
  }, []);
  return page;
}

/** The page the history and overrides are about: the last scan's, else the tab's. Stable per key. */
function usePageOf(live: ScanOutcome | null, tabPage: PageIdentity | null): PageIdentity | null {
  const key = live?.saveable ? live.record.pageKey : (tabPage?.key ?? null);
  const origin = live?.saveable ? live.record.origin : (tabPage?.origin ?? null);
  return useMemo(() => (key === null || origin === null ? null : { key, origin }), [key, origin]);
}

/**
 * Whether the live page can outline a saved scan: only while the panel's live
 * scan is of the same snapshot (so the same node ids) and its page is still
 * connected.
 */
function outlineState(snapshotHash: string, live: ScanOutcome | null, pageGone: boolean): OutlineState {
  if (!live) return 'unknown';
  return live.record.snapshotHash === snapshotHash && !pageGone && live.page.connected ? 'live' : 'changed';
}
