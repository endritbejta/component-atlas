import type { Page } from '@playwright/test';

/** One window scroll position, `at` ms after the trace started. */
export interface ScrollStep {
  at: number;
  x: number;
  y: number;
}

declare global {
  // Set by ScrollTrace.start() in the page's main world; `var` is how a global is declared.
  var __componentAtlasScrollTrace: { started: number; steps: ScrollStep[] } | undefined;
}

/**
 * Records where a page's window was scrolled, and when, so another run of the
 * same page can be scrolled exactly the same way. Pages react to scrolling
 * (infinite-scroll loaders, lazy ad slots, analytics impressions), so a
 * comparison of their errors is fair only when both runs scrolled alike.
 */
export class ScrollTrace {
  private constructor(private readonly page: Page) {}

  static async start(page: Page): Promise<ScrollTrace> {
    await page.evaluate(() => {
      const trace = { started: performance.now(), steps: [] as ScrollStep[] };
      globalThis.__componentAtlasScrollTrace = trace;
      addEventListener(
        'scroll',
        () => {
          trace.steps.push({ at: performance.now() - trace.started, x: scrollX, y: scrollY });
        },
        { passive: true },
      );
    });
    return new ScrollTrace(page);
  }

  async stop(): Promise<ScrollStep[]> {
    return this.page.evaluate(() => globalThis.__componentAtlasScrollTrace?.steps ?? []);
  }
}

/** Scrolls `page` through `steps` at their times from now, and resolves after the last. */
export async function replayScrollTrace(page: Page, steps: readonly ScrollStep[]): Promise<void> {
  await page.evaluate(async (trace) => {
    const started = performance.now();
    for (const step of trace) {
      const wait = step.at - (performance.now() - started);
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      scrollTo({ left: step.x, top: step.y, behavior: 'instant' });
    }
  }, steps);
}
