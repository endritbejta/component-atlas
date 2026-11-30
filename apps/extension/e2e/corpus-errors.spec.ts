import type { Page } from '@playwright/test';
import {
  corpusSelection,
  launchForCorpus,
  replayCorpusPage,
  scanCorpusPage,
  settleCorpusPage,
  type CorpusPage,
} from './support/corpus';
import { errorsAttributableToExtension, recordPageErrors, type PageErrorRecord } from './support/page-errors';
import { ScrollTrace, replayScrollTrace, type ScrollStep } from './support/scroll-trace';
import { collectErrors, corpusTest as test, expect } from './support/test';

/**
 * Non-interference on the 20 corpus pages, replayed offline from their
 * archives (opt-in: record the archives first, see support/corpus.ts):
 *
 *   pnpm test:page-errors
 *   ATLAS_CORPUS=news-hn,docs-vue pnpm --filter @component-atlas/extension exec playwright test corpus-errors
 *
 * Each page runs once with the extension doing everything a user does to a
 * page (scan, hover, pin, X-ray, the detail view, thumbnails and Capture
 * all), and once as a baseline in which the extension never acts, scrolled
 * exactly as the first run was (Capture all scrolls the page, and pages react
 * to scrolling) and kept open as long. The baseline runs in the same browser
 * set-up with the extension installed but never clicked: it has no content
 * script, so it touches no page until clicked, while bot checks such as
 * Cloudflare Turnstile fail differently in a browser launched another way. Errors the page reports only with the extension, or
 * that name the extension's code, fail the test. If some do, the baseline is
 * repeated, since pages log some errors only now and then.
 */
const pages = corpusSelection(process.env.ATLAS_CORPUS);
const EXTRA_BASELINES = 2;
/** After the last action, errors it set off (a failed request, a timer) still have this long to show. */
const AFTERMATH_MS = 3_000;

test.describe('page errors on corpus pages', () => {
  test.skip(
    pages.length === 0,
    'Set ATLAS_CORPUS=1 (or slugs) after `pnpm capture --list fixtures/corpus.txt --archive`.',
  );
  test.describe.configure({ timeout: 240_000 });

  for (const corpusPage of pages) {
    test(corpusPage.slug, async ({ extension }) => {
      const tab = extension.context.pages()[0] ?? (await extension.context.newPage());
      const recorded = recordPageErrors(tab);
      let trace: ScrollTrace | undefined;
      const opened = Date.now();
      const { page, panel } = await scanCorpusPage(extension, corpusPage, {
        beforeScan: async (settled) => {
          trace = await ScrollTrace.start(settled);
        },
      });
      expect(page).toBe(tab);
      const panelErrors = collectErrors(panel);
      await exercise(page, panel);
      // Frozen here: the page stays open while the baselines run, and pages log on timers.
      const pageErrors = [...recorded];
      const run: ExtensionRun = { durationMs: Date.now() - opened, scrolls: (await trace?.stop()) ?? [] };

      const baselines = [await baselineRun(corpusPage, run)];
      let blamed = errorsAttributableToExtension(pageErrors, baselines);
      for (let extra = 0; blamed.length > 0 && extra < EXTRA_BASELINES; extra++) {
        baselines.push(await baselineRun(corpusPage, run));
        blamed = errorsAttributableToExtension(pageErrors, baselines);
      }
      console.log(
        `[errors] ${corpusPage.slug}: ${pageErrors.length} with the extension (${run.scrolls.length} scrolls), ` +
          `${baselines.map((errors) => errors.length).join('/')} without; ${blamed.length} attributable`,
      );
      expect(blamed, 'page errors attributable to the extension').toEqual([]);
      expect(panelErrors, 'errors in the panel').toEqual([]);
    });
  }
});

/** Everything the extension does to a page after a scan. */
async function exercise(page: Page, panel: Page): Promise<void> {
  const rows = panel.getByTestId('component-row');
  await rows.first().hover(); // transient outlines
  await rows.first().click(); // pinned outlines with badges
  await panel.getByRole('button', { name: 'X-ray' }).click(); // every component at once
  await panel.getByRole('button', { name: 'X-ray' }).click();
  await rows.first().hover();
  await rows.first().getByRole('button', { name: /^Open/ }).click(); // detail view: measure, thumbnails
  await expect(panel.getByTestId('instance').first()).not.toHaveAttribute('data-state', 'pending');
  await panel.keyboard.press('Escape');
  // Capture all hides the overlay, scrolls, captures and scrolls back. It is offered only while
  // some thumbnail is missing; it may already be gone once the ones in view are captured.
  const captureAll = panel.getByTestId('capture-all');
  if (await captureAll.isVisible()) {
    await captureAll.click();
    await expect(panel.getByTestId('capture-progress')).toBeHidden({ timeout: 120_000 });
  }
  await page.waitForTimeout(AFTERMATH_MS);
}

/** What the baseline repeats of the run with the extension: how long the page was open, and how it scrolled. */
interface ExtensionRun {
  /** From opening the page to the end of the run. */
  durationMs: number;
  /** From the page having settled. */
  scrolls: ScrollStep[];
}

/** The same page, the extension never clicked, scrolled exactly the same way and open as long. */
async function baselineRun(corpusPage: CorpusPage, run: ExtensionRun): Promise<PageErrorRecord[]> {
  const browser = await launchForCorpus();
  try {
    const page = browser.context.pages()[0] ?? (await browser.context.newPage());
    const recorded = recordPageErrors(page);
    const opened = Date.now();
    const url = await replayCorpusPage(browser.context, corpusPage);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await settleCorpusPage(page);
    await replayScrollTrace(page, run.scrolls);
    await page.waitForTimeout(Math.max(0, run.durationMs - (Date.now() - opened)));
    return [...recorded];
  } finally {
    await browser.close();
  }
}
