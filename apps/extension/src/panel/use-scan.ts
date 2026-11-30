import { isOperationError, toOperationError } from '@component-atlas/messaging';
import {
  analyzeOperation,
  scanOperation,
  type AnalyzeErrorCode,
  type PageAnalysis,
  type ScanErrorCode,
  type ScanRequest,
  type ScanTimings,
} from '@component-atlas/schema';
import { pageIdentity } from '@component-atlas/storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EngineClient } from '../engine/engine-client';
import { describeScan, type ScanDraft } from './history/scan-record';
import { PageClient } from './page-client';
import { PageConnection } from './page-connection';
import { ScanTimeline } from './scan-timeline';
import { scanTab, type ScanStep } from './scan-tab';
import { resolveTargetTabId } from './target-tab';

export type ScanFailureCode = ScanErrorCode | AnalyzeErrorCode;

export interface ScanFailure {
  code: ScanFailureCode;
  message: string;
  /**
   * "Allow access to file URLs" is off. Chrome then hides file:// tabs from the
   * extension entirely, so a local file can't be told apart from `no_access`.
   */
  fileAccessOff: boolean;
}

export interface ScanOutcome {
  /** What the history keeps of the scan: its page, settings, statistics and timings. */
  record: ScanDraft;
  analysis: PageAnalysis;
  page: PageClient;
  /** False for a page with no history identity (a `data:` URL, say): it is shown but not saved. */
  saveable: boolean;
  /** The scan's User Timing measures; the inventory records the last one once it has painted. */
  timeline: ScanTimeline;
}

export type ScanState =
  | { status: 'idle' }
  | { status: 'scanning'; step: ScanStep | null }
  | { status: 'done'; outcome: ScanOutcome; pageGone: boolean }
  | { status: 'failed'; failure: ScanFailure };

async function describeFailure(error: unknown): Promise<ScanFailure> {
  const { code, message } = isOperationError(analyzeOperation, error)
    ? error
    : toOperationError(scanOperation, error);
  const fileAccessOff = code === 'no_access' && !(await chrome.extension.isAllowedFileSchemeAccess());
  return { code, message, fileAccessOff };
}

/**
 * Scan state for the panel: extract the target tab, stream the snapshot, run
 * the engine on it in the worker, and keep the page connection open for the
 * highlight commands that follow.
 */
export function useScan() {
  const [state, setState] = useState<ScanState>({ status: 'idle' });
  const inFlight = useRef<AbortController | null>(null);
  const connection = useRef<PageConnection | null>(null);
  const engineRef = useRef<EngineClient | null>(null);
  /** Stops watching the previous scan's page for a disconnect; a connection outlives its scans. */
  const stopWatchingPage = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      inFlight.current?.abort();
      stopWatchingPage.current?.();
      connection.current?.disconnect();
      engineRef.current?.dispose();
    },
    [],
  );

  const start = useCallback(async (request: ScanRequest) => {
    const controller = new AbortController();
    inFlight.current?.abort();
    inFlight.current = controller;
    stopWatchingPage.current?.();
    stopWatchingPage.current = null;
    const { signal } = controller;
    setState({ status: 'scanning', step: null });
    const timeline = new ScanTimeline();
    const { startedAt } = timeline;
    const scannedAt = Date.now();
    try {
      const tabId = await resolveTargetTabId();
      let page = connection.current;
      if (!page || page.closed || page.tabId !== tabId) {
        page?.disconnect();
        page = connection.current = await PageConnection.open(tabId);
      }
      const engine = (engineRef.current ??= new EngineClient());
      const upload = engine.upload();
      const scanned = await scanTab(page, request, {
        signal,
        onStep: (step) => {
          setState({ status: 'scanning', step });
        },
        onChunk: (seq, nodes) => {
          upload.add(seq, nodes);
        },
      });
      const { scanId, meta } = scanned;
      const extractedAt = performance.now();
      timeline.collected(extractedAt);
      setState({ status: 'scanning', step: { stage: 'analysing', nodes: meta.counts.nodes } });
      const { analysis, snapshot } = await upload.analyze(scanned, { signal });
      const analysedAt = performance.now();

      const extract = meta.durations.total;
      const timings: ScanTimings = {
        total: analysedAt - startedAt,
        extract,
        transfer: Math.max(0, extractedAt - startedAt - extract),
        analyse: analysedAt - extractedAt,
        engine: analysis.timings.total,
      };
      timeline.analysed(extractedAt, analysedAt, {
        timings,
        phases: meta.durations,
        nodes: meta.counts.nodes,
      });
      const identity = pageIdentity(meta.url);
      const record = await describeScan({
        scanId,
        page: identity ?? { key: meta.url, origin: meta.url },
        request,
        meta,
        snapshot,
        analysis,
        timings,
        scannedAt,
      });
      const outcome: ScanOutcome = {
        record,
        analysis,
        page: new PageClient(page, scanId),
        saveable: identity !== null,
        timeline,
      };
      if (signal.aborted) return;
      setState({ status: 'done', outcome, pageGone: page.closed });
      stopWatchingPage.current = page.onClose(() => {
        setState((current) =>
          current.status === 'done' && current.outcome === outcome ? { ...current, pageGone: true } : current,
        );
      });
    } catch (error) {
      if (inFlight.current === controller)
        setState({ status: 'failed', failure: await describeFailure(error) });
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
    }
  }, []);

  const cancel = useCallback(() => {
    inFlight.current?.abort();
  }, []);

  return { state, start, cancel };
}
