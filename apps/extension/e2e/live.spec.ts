import { expectComponentAligned } from './support/alignment';
import { corpusPages } from './support/corpus';
import { OverlayProbe } from './support/overlay-probe';
import { expect, test } from './support/test';

/**
 * Live check on real sites from fixtures/corpus.txt (opt-in: needs the network
 * and depends on third-party pages, so it is not part of `pnpm test`):
 *
 *   ATLAS_LIVE=1 pnpm --filter @component-atlas/extension exec playwright test live
 *   ATLAS_LIVE=books-toscrape,news-hn …   (only some slugs)
 *
 * For each page: scan, check that every listed component has a unique
 * PascalCase name, then for the largest components open the detail view,
 * which measures every instance through the page script, and check that each
 * focus outline the overlay draws is within 1 px of that instance's rect.
 * Repeated after a window scroll and after a resize. Prints the scan timings.
 * corpus-alignment.spec.ts runs the same check offline on all 20 pages.
 */
const LIVE = process.env.ATLAS_LIVE;
const DEFAULT_SLUGS = ['shop-books-toscrape', 'shop-scrapeme-woo', 'docs-python', 'news-hn', 'dash-adminlte'];
const COMPONENTS_PER_PAGE = 4;

const pages = corpusPages(LIVE && LIVE !== '1' ? LIVE.split(',') : DEFAULT_SLUGS);

test.describe('live corpus pages', () => {
  test.skip(!LIVE, 'Set ATLAS_LIVE=1 to run against live sites.');
  test.describe.configure({ timeout: 120_000 });

  for (const { slug, url } of pages) {
    test(slug, async ({ extension }) => {
      const { page, tabId } = await extension.openTab(url);
      await page.waitForLoadState('load');
      await extension.clickToolbarIcon(page);
      const panel = await extension.openPanel(tabId);

      const clicked = Date.now();
      await panel.getByRole('button', { name: 'Scan page' }).click();
      await expect(panel.getByTestId('component-list')).toBeVisible({ timeout: 60_000 });
      const visibleAfter = Date.now() - clicked;
      const timing = await panel
        .getByTestId('scan-timing')
        .evaluate((element: HTMLElement) => Object.fromEntries(Object.entries(element.dataset)));
      const elements = await panel.getByTestId('stat-elements').textContent();
      console.log(
        `[live] ${slug}: ${elements} elements; list visible ${visibleAfter} ms after the click; ` +
          `total ${timing.totalMs} ms = extract ${timing.extractMs} + transfer ${timing.transferMs} + ` +
          `analyse ${timing.analyseMs} (engine ${timing.engineMs})`,
      );

      const names = await panel.getByTestId('component-name').allTextContents();
      console.log(`[live] ${slug}: ${names.slice(0, 12).join(', ')}`);
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) expect(name).toMatch(/^[A-Z][A-Za-z0-9]*$/);
      expect(new Set(names).size).toBe(names.length);

      const probe = await OverlayProbe.attach(page);
      const checked: string[] = [];
      for (let index = 0; index < COMPONENTS_PER_PAGE; index++) {
        const row = panel.getByTestId('component-row').nth(index);
        const name = (await row.getByTestId('component-name').textContent()) ?? '';
        for (const step of ['initial', 'scrolled', 'resized'] as const) {
          if (step === 'scrolled')
            await page.evaluate(() => {
              scrollBy(0, Math.min(1200, document.documentElement.scrollHeight / 3));
            });
          if (step === 'resized') await page.setViewportSize({ width: 1024, height: 700 });
          const { compared, instances } = await expectComponentAligned(panel, page, probe, index);
          checked.push(`${name} [${step}]: ${compared}/${instances} instances within 1 px`);
          console.log(`[live] ${slug}: ${checked.at(-1) ?? ''}`);
        }
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.evaluate(() => {
          scrollTo(0, 0);
        });
      }
    });
  }
});
