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
 * A snapshot plus what only the page can keep: the live element behind each
 * node and its structural hash (see structure/hash.ts), both parallel to
 * `snapshot.nodes`. The content script uses them to find nodes again after the scan.
 */
export interface PageExtraction {
  snapshot: Snapshot;
  elements: readonly Element[];
  hashes: readonly number[];
}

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
  options: ExtractOptions = {},
): Promise<Snapshot> {
  return (await extractPage(document, host, options)).snapshot;
}

/** extractSnapshot, keeping the live elements and structural hashes behind the nodes. */
export async function extractPage(
  document: Document,
  host: ExtractorHost,
  { deep = false, redactText = false, maxElements = MAX_ELEMENTS, signal, onProgress }: ExtractOptions = {},
): Promise<PageExtraction> {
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
  return {
    snapshot: { meta, nodes: structure.nodes },
    elements: structure.elements,
    hashes: structure.hashes,
  };
}

/**
 * The structural hash `element` would get in a scan of the page as it is now:
 * the same walk, rules and run caps, over its subtree only. Equal to the
 * scan's hash for an unchanged node, so it tells whether an element found
 * after a re-render is still the node that was scanned. Synchronous: a
 * component subtree is small.
 */
export function structuralHash(element: Element, host: Pick<ExtractorHost, 'resolveShadowRoot'>): number {
  const work = extractStructure(element.ownerDocument, {
    root: element,
    redactText: true, // only the text kind enters the hash
    maxElements: MAX_ELEMENTS,
    resolveShadowRoot: host.resolveShadowRoot,
  });
  let step = work.next();
  while (!step.done) step = work.next();
  const hash = step.value.hashes[0];
  if (hash === undefined) throw new Error('A subtree walk always records its root.');
  return hash;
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
