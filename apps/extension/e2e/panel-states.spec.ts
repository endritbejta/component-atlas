import type { Locator, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { corpusSelection, scanCorpusPage } from './support/corpus';
import { SYNTHETIC_DIR, serveFixture } from './support/fixture-server';
import { corpusTest, expect, test } from './support/test';

/*
 * The panel's main states in the Butter Bloom design, end to end in the built
 * extension: empty, loading, the list with a selection, X-ray, the detail
 * view, a notice and the history. Each state is asserted; with
 * ATLAS_DESIGN_SHOTS=1 (`pnpm design:screenshots`) each is also saved to
 * docs/design/ beside the mockup, for review. The last test does X-ray on a
 * replayed corpus page (opt-in with ATLAS_CORPUS, as the alignment suite).
 */

const SHOTS_DIR = process.env.ATLAS_DESIGN_SHOTS
  ? path.resolve(import.meta.dirname, '../../../docs/design/screenshots')
  : null;
/** About Chrome's default side panel width, and the mockup's wider one. */
const PANEL = { width: 420, height: 860 } as const;
const WIDE_PANEL = { width: 620, height: 860 } as const;
const PAGE_QUERY = '?elements=2000';
const TIMEOUT_MS = 60_000;

/** The palette's surfaces and text, as computed styles report them. */
const BASE = 'rgb(255, 252, 244)';
const PRIMARY_TEXT = 'rgb(23, 25, 31)';

/** Lets a resize or a state change finish painting before a screenshot. */
const SETTLE_MS = 300;

async function shoot(target: Page, name: string): Promise<void> {
  if (!SHOTS_DIR) return;
  await target.mouse.move(0, 0); // no hover state in the picture
  await target.waitForTimeout(SETTLE_MS);
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await target.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`), animations: 'disabled' });
}

const style = (locator: Locator, property: string) =>
  locator.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);

test.describe.configure({ timeout: 120_000 });

test('the panel in each of its main states', async ({ extension }) => {
  const server = await serveFixture('large-page.html', SYNTHETIC_DIR);
  try {
    const { page, tabId } = await extension.openTab(`${server.url}${PAGE_QUERY}`);
    await extension.clickToolbarIcon(page);
    const panel = await extension.openPanel(tabId, { ownWindow: true });
    await panel.setViewportSize(PANEL);

    // Empty: before the first scan, on the Butter Bloom surfaces.
    await expect(panel.getByTestId('empty-state')).toBeVisible();
    expect(await style(panel.locator('body'), 'background-color')).toBe(BASE);
    expect(await style(panel.locator('body'), 'color')).toBe(PRIMARY_TEXT);
    await shoot(panel, '01-empty');

    // Loading: a deep scan scrolls the page first, which keeps the progress up long enough to see.
    await panel.getByRole('checkbox', { name: 'Deep' }).check();
    await panel.getByRole('button', { name: 'Scan page' }).click();
    await expect(panel.getByTestId('scan-progress')).toBeVisible();
    await expect(panel.getByTestId('empty-state')).toBeHidden();
    await shoot(panel, '02-loading');
    await panel.getByTestId('component-list').waitFor({ timeout: TIMEOUT_MS });

    // The list, every thumbnail captured, the second row selected and pinned.
    await panel.getByTestId('capture-all').click();
    await panel.getByTestId('capture-all').waitFor({ timeout: TIMEOUT_MS });
    const rows = panel.getByTestId('component-row');
    const selected = rows.nth(1);
    await selected.click();
    await expect(selected).toHaveClass(/\bpinned\b/);
    await expect(selected).toHaveAttribute('aria-selected', 'true');
    expect(await style(selected, 'background-color')).not.toBe(BASE);
    // Type, variants, atoms and instances are columns: each lines up with its heading.
    const head = panel.locator('.list-head');
    const edges = async (cells: Locator[]) =>
      Promise.all(
        cells.map(async (cell, index) => {
          const box = await cell.boundingBox();
          // The type column is left-aligned, the counts right-aligned.
          return Math.round(index === 0 ? (box?.x ?? 0) : (box?.x ?? 0) + (box?.width ?? 0));
        }),
      );
    const headings = await edges([1, 2, 3, 4].map((index) => head.locator(':scope > span').nth(index)));
    const cells = await edges(
      ['component-category', 'variant-count', 'atom-count', 'instance-count'].map((id) =>
        rows.first().getByTestId(id),
      ),
    );
    expect(cells).toEqual(headings);
    await shoot(panel, '03-list-selected');
    await panel.setViewportSize(WIDE_PANEL);
    await shoot(panel, '04-list-wide');
    await panel.setViewportSize(PANEL);

    // Keyboard: the list takes focus with a visible ring, and j moves the selection.
    await panel.getByTestId('component-list').focus();
    await panel.keyboard.press('j');
    await expect(rows.nth(2)).toHaveAttribute('aria-selected', 'true');

    // X-ray outlines every component on the page, its badges in the design's label style.
    await panel.getByRole('button', { name: 'X-ray' }).click();
    await expect(panel.getByRole('button', { name: 'X-ray' })).toHaveAttribute('aria-pressed', 'true');
    await page.bringToFront();
    await shoot(page, '05-xray-page');

    // The detail view of the selected component.
    await panel.bringToFront();
    await panel.getByRole('button', { name: 'X-ray' }).click();
    await panel.keyboard.press('Enter');
    const detail = panel.getByTestId('component-detail');
    await expect(detail).toBeVisible();
    await expect(detail.getByTestId('confidence')).toBeVisible();
    await shoot(panel, '06-detail');
    await panel.keyboard.press('Escape');
    await expect(panel.getByTestId('component-list')).toBeVisible();

    // History, with the scan just made.
    await panel.getByTestId('history-toggle').click();
    await expect(panel.getByTestId('history-scan')).toHaveCount(1);
    await shoot(panel, '07-history');
    await panel.getByTestId('history-toggle').click();

    // A notice: the page reloaded under the scan.
    await page.reload();
    await expect(panel.getByTestId('page-gone')).toBeVisible({ timeout: TIMEOUT_MS });
    await expect(panel.getByTestId('page-gone')).toHaveAttribute('data-tone', 'warning');
    await shoot(panel, '08-notice');
  } finally {
    await server.close();
  }
});

const corpusPages = corpusSelection(process.env.ATLAS_CORPUS).slice(0, 1);

corpusTest('X-ray on a corpus page', async ({ extension }) => {
  corpusTest.skip(corpusPages.length === 0, 'Set ATLAS_CORPUS=1 (or a slug) to replay a corpus page.');
  corpusTest.setTimeout(180_000);
  const [corpusPage] = corpusPages;
  if (!corpusPage) return;
  const { page, panel } = await scanCorpusPage(extension, corpusPage);
  await panel.setViewportSize(PANEL);
  await panel.getByRole('button', { name: 'X-ray' }).click();
  await page.bringToFront();
  await shoot(page, `09-xray-corpus-${corpusPage.slug}`);
  await shoot(panel, `10-list-corpus-${corpusPage.slug}`);
});
