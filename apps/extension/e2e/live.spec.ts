import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { OverlayProbe, type Rect } from './support/overlay-probe';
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
 */
const LIVE = process.env.ATLAS_LIVE;
const DEFAULT_SLUGS = ['shop-books-toscrape', 'shop-scrapeme-woo', 'docs-python', 'news-hn', 'dash-adminlte'];
const COMPONENTS_PER_PAGE = 4;
const TOLERANCE_PX = 1;

const corpus = new Map(
  fs
    .readFileSync(path.resolve(import.meta.dirname, '../../../fixtures/corpus.txt'), 'utf8')
    .split('\n')
    .filter((line) => line.trim() && !line.startsWith('#'))
    .map((line) => {
      const [slug = '', , , , url = ''] = line.trim().split(/\s+/);
      return [slug, url] as const;
    }),
);
const slugs = LIVE && LIVE !== '1' ? LIVE.split(',') : DEFAULT_SLUGS;

test.describe('live corpus pages', () => {
  test.skip(!LIVE, 'Set ATLAS_LIVE=1 to run against live sites.');
  test.describe.configure({ timeout: 120_000 });

  for (const slug of slugs) {
    test(slug, async ({ extension }) => {
      const url = corpus.get(slug);
      if (!url) throw new Error(`${slug} is not in fixtures/corpus.txt`);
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
          const outcome = await checkComponent(panel, page, probe, index);
          checked.push(`${name} [${step}]: ${outcome}`);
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

/**
 * Opens component `index`'s detail view (which pins it and measures its
 * instances), then compares every visible focus outline with its instance.
 */
async function checkComponent(panel: Page, page: Page, probe: OverlayProbe, index: number): Promise<string> {
  const row = panel.getByTestId('component-row').nth(index);
  await row.hover(); // the open button only shows on the hovered or selected row
  await row.getByRole('button', { name: /^Open/ }).click();
  const instances = panel.getByTestId('instance');
  await expect(instances.first()).not.toHaveAttribute('data-state', 'pending');
  const measured = await instances.evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute('data-rect')?.split(' ').map(Number) ?? null),
  );

  let compared = 0;
  await expect
    .poll(async () => {
      const [boxes, scroll] = await Promise.all([
        probe.boxes('focus'),
        page.evaluate(() => [scrollX, scrollY] as const),
      ]);
      compared = 0;
      for (const box of boxes) {
        const rect = measured[box.index];
        if (!rect || (rect[2] === 0 && rect[3] === 0)) continue;
        if (!box.rect) return `instance ${box.index + 1} has no outline`;
        const expected: Rect = [
          (rect[0] ?? 0) - scroll[0],
          (rect[1] ?? 0) - scroll[1],
          rect[2] ?? 0,
          rect[3] ?? 0,
        ];
        const worst = Math.max(...box.rect.map((value, i) => Math.abs(value - (expected[i] ?? 0))));
        if (worst > TOLERANCE_PX) return `instance ${box.index + 1} is ${worst.toFixed(1)} px off`;
        compared++;
      }
      return 'aligned';
    })
    .toBe('aligned');

  await panel.keyboard.press('Escape'); // back to the list, highlight cleared
  return `${compared}/${measured.length} instances within ${TOLERANCE_PX} px`;
}
