import type { Page } from '@playwright/test';
import type { ExtensionBrowser } from '../support/extension-browser';
import { attributeLongTasks, type AnimationFrame, type LongTask } from './long-tasks';
import type { BenchRun } from './report';

/** The panel's end-to-end User Timing measure (apps/extension/src/config.ts, SCAN_MEASURE_PREFIX). */
const SCAN_MEASURE = 'component-atlas:scan';
const SCAN_TIMEOUT_MS = 60_000;
/** PerformanceObserver delivers entries in a later task; this lets the scan's last ones arrive. */
const OBSERVER_FLUSH_MS = 250;

export type BenchErrorCode = 'scan_failed' | 'missing_measure' | 'bad_args';

export class BenchError extends Error {
  override readonly name = 'BenchError';

  constructor(
    readonly code: BenchErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

/**
 * Installs `longtask` and `long-animation-frame` observers in a page's main
 * world, collecting into a global the benchmark reads back. Source text, not
 * a function: tsx would wrap named functions in a helper the page lacks.
 */
const INSTALL_OBSERVERS = `(() => {
  const store = (globalThis.__componentAtlasBench = { longTasks: [], frames: [] });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) store.longTasks.push({ startTime: entry.startTime, duration: entry.duration });
  }).observe({ type: 'longtask' });
  if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        store.frames.push({
          startTime: entry.startTime,
          duration: entry.duration,
          scripts: entry.scripts.map((script) => ({
            sourceURL: script.sourceURL,
            startTime: script.startTime,
            duration: script.duration,
          })),
        });
    }).observe({ type: 'long-animation-frame' });
  }
})()`;

interface Observed {
  longTasks: LongTask[];
  frames: AnimationFrame[];
}

const POLL_MS = 25;

/**
 * Waits until `expression` is true in `page`. Not `waitForFunction`: it
 * compiles its predicate with eval, which the extension's CSP forbids in the panel.
 * @throws BenchError `scan_failed` on timeout
 */
async function pollUntil(page: Page, expression: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await page.evaluate(expression))) {
    if (Date.now() > deadline)
      throw new BenchError('scan_failed', `Timed out after ${timeoutMs} ms waiting for ${expression}`);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

const readObserved = (page: Page) => page.evaluate<Observed>('globalThis.__componentAtlasBench');

/** What the panel's `component-atlas:scan` measure carries (ScanMeasureDetail in scan-timeline.ts). */
interface ScanMeasure {
  startTime: number;
  duration: number;
  detail: {
    timings: { total: number; extract: number; transfer: number; analyse: number; engine: number };
    renderMs: number;
    phases: { stabilise: number; structure: number; styles: number };
    nodes: number;
  };
}

/** Loads the page to scan and waits until it is ready; corpus pages settle differently (`openCorpusPage`). */
export type PageOpener = (extension: ExtensionBrowser, url: string) => Promise<{ page: Page; tabId: number }>;

export interface MeasuredScan {
  run: BenchRun;
  /** Elements in the page's document, and nodes in the snapshot. */
  elements: number;
  nodes: number;
}

/**
 * Loads `url` and scans it once, the way a user does: toolbar click, panel
 * (in its own window, so the page stays visible), Scan page. Times come
 * from the panel's own User Timing measures; long tasks from observers on
 * both main threads, limited to the scan's time window.
 */
export async function measureScan(
  extension: ExtensionBrowser,
  url: string,
  open: PageOpener = (browser, target) => browser.openTab(target),
): Promise<MeasuredScan> {
  const { page, tabId } = await open(extension, url);
  await page.evaluate(INSTALL_OBSERVERS);
  const elements = await page.evaluate<number>('document.getElementsByTagName("*").length');
  await extension.clickToolbarIcon(page);
  const panel = await extension.openPanel(tabId, { ownWindow: true });
  try {
    await panel.evaluate(INSTALL_OBSERVERS);
    const pageStart = await page.evaluate<number>('performance.now()');
    await panel.getByRole('button', { name: 'Scan page' }).click();
    await pollUntil(
      panel,
      `performance.getEntriesByName('${SCAN_MEASURE}').length > 0 ||
        document.querySelector('[data-testid="scan-error"]') !== null`,
      SCAN_TIMEOUT_MS,
    );
    const failure = panel.getByTestId('scan-error');
    if ((await failure.count()) > 0) {
      throw new BenchError('scan_failed', `Scan of ${url} failed: ${(await failure.textContent()) ?? ''}`);
    }
    const pageEnd = await page.evaluate<number>('performance.now()');
    const measure = await panel.evaluate<ScanMeasure | undefined>(
      `(() => { const [entry] = performance.getEntriesByName('${SCAN_MEASURE}');
        return entry && { startTime: entry.startTime, duration: entry.duration, detail: entry.detail }; })()`,
    );
    if (!measure) throw new BenchError('missing_measure', `The panel recorded no ${SCAN_MEASURE} measure.`);

    await page.waitForTimeout(OBSERVER_FLUSH_MS);
    const [onPage, inPanel] = await Promise.all([readObserved(page), readObserved(panel)]);
    const pageTasks = attributeLongTasks(onPage.longTasks, onPage.frames, { start: pageStart, end: pageEnd });
    // The panel is all extension code: every task of the scan's window there is the scan's.
    const panelTasks = attributeLongTasks(inPanel.longTasks, [], {
      start: measure.startTime,
      end: measure.startTime + measure.duration,
    });
    const { timings, phases, renderMs } = measure.detail;
    return {
      elements,
      nodes: measure.detail.nodes,
      run: {
        totalMs: measure.duration,
        stages: {
          extract: timings.extract,
          stabilise: phases.stabilise,
          structure: phases.structure,
          styles: phases.styles,
          transfer: timings.transfer,
          analyse: timings.analyse,
          engine: timings.engine,
          render: renderMs,
        },
        pageLongestTaskMs: pageTasks.scanLongestMs,
        pageOwnLongestTaskMs: pageTasks.pageLongestMs,
        panelLongestTaskMs: panelTasks.scanLongestMs,
      },
    };
  } finally {
    await panel.close();
  }
}
