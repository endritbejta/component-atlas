import { SNAPSHOT_VERSION, type ScanPhase, type Snapshot, type SnapshotMeta } from '@component-atlas/schema';
import { EXTRACTOR_VERSION, MAX_ELEMENTS } from './config';
import { throwIfCancelled } from './errors';
import type { ExtractorHost } from './host';
import { runSliced } from './slicing';
import { deepScroll, waitForStability } from './stabilise';
import { applyStyles } from './style/pass';
import { extractStructure } from './structure/walk';

export interface ExtractOptions {
  /** Scroll through the page before extracting, so lazy content renders. */
  deep?: boolean;
  /** Leave text samples out. */
  redactText?: boolean;
  /** Overrides MAX_ELEMENTS; tests use it to exercise truncation. */
  maxElements?: number;
  signal?: AbortSignal;
  onProgress?: (progress: ExtractProgress) => void;
}

export interface ExtractProgress {
  phase: ScanPhase;
  /** Phase-specific count: screens scrolled, nodes recorded, nodes styled. */
  done: number;
}

const roundMs = (ms: number) => Math.round(ms * 10) / 10;

/**
 * Extracts a snapshot of `document`: waits for the page to settle, optionally
 * scrolls through it, then records its structure (pass 1) and the computed
 * style of the nodes that need it (pass 2), in time slices.
 *
 * Throws ExtractorError('cancelled') when `signal` aborts.
 */
export async function extractSnapshot(
  document: Document,
  host: ExtractorHost,
  { deep = false, redactText = false, maxElements = MAX_ELEMENTS, signal, onProgress }: ExtractOptions = {},
): Promise<Snapshot> {
  const view = document.defaultView;
  if (!view) throw new Error('extractSnapshot needs a document with a window.');
  const { clock } = host;
  const report = (phase: ScanPhase) => (done: number) => onProgress?.({ phase, done });
  const timer = phaseTimer(clock);

  report('stabilise')(0);
  let settled = await timer.time('stabilise', () => waitForStability(document, clock, signal));
  if (deep) {
    await timer.time('deepScan', () => deepScroll(document, clock, { signal, onScreen: report('deepScan') }));
    settled = await timer.time('stabilise', () => waitForStability(document, clock, signal));
  }
  throwIfCancelled(signal);

  const documentSize = {
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
  };
  const structure = await timer.time('structure', () =>
    runSliced(
      extractStructure(document, { redactText, maxElements, resolveShadowRoot: host.resolveShadowRoot }),
      host,
      { signal, onSlice: report('structure') },
    ),
  );
  const styled = await timer.time('styles', () =>
    runSliced(applyStyles(structure, view), host, { signal, onSlice: report('styles') }),
  );

  const meta: SnapshotMeta = {
    snapshotVersion: SNAPSHOT_VERSION,
    extractorVersion: EXTRACTOR_VERSION,
    url: document.URL,
    viewport: { width: view.innerWidth, height: view.innerHeight },
    devicePixelRatio: view.devicePixelRatio,
    documentSize,
    counts: {
      nodes: structure.nodes.length,
      visited: structure.visited,
      styled,
      omitted: structure.omitted,
      shadowRoots: structure.shadowRoots,
    },
    truncated: structure.truncated,
    settled,
    durations: timer.durations(),
  };
  return { meta, nodes: structure.nodes };
}

/** Accumulates wall-clock time per phase; a phase that runs twice (stabilise around a deep scan) adds up. */
function phaseTimer(clock: ExtractorHost['clock']) {
  const started = clock.now();
  const spent = { stabilise: 0, deepScan: 0, structure: 0, styles: 0 };
  return {
    async time<T>(phase: keyof typeof spent, work: () => Promise<T>): Promise<T> {
      const phaseStart = clock.now();
      try {
        return await work();
      } finally {
        spent[phase] += clock.now() - phaseStart;
      }
    },
    durations: (): SnapshotMeta['durations'] => ({
      stabilise: roundMs(spent.stabilise),
      deepScan: roundMs(spent.deepScan),
      structure: roundMs(spent.structure),
      styles: roundMs(spent.styles),
      total: roundMs(clock.now() - started),
    }),
  };
}
