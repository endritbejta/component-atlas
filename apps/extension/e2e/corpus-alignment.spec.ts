import type { Page } from '@playwright/test';
import { expectComponentAligned, openComponent, closeComponent } from './support/alignment';
import { corpusSelection, scanCorpusPage } from './support/corpus';
import { SYNTHETIC_DIR, serveFixture } from './support/fixture-server';
import { OverlayProbe, type Rect } from './support/overlay-probe';
import { corpusTest, expect, test } from './support/test';

/**
 * Highlight alignment on the 20 corpus pages, replayed offline from their
 * archives (opt-in: record the archives first, see support/corpus.ts):
 *
 *   pnpm test:alignment
 *   ATLAS_CORPUS=docs-vue,dash-mui pnpm --filter @component-atlas/extension exec playwright test corpus-alignment
 *
 * For the largest components of each page, and for components inside the
 * page's main inner scroll container, every outline must stay within 1 px of
 * its instance's getBoundingClientRect() as it is first drawn, after a window
 * scroll, after a resize and after scrolling the inner container. A page with
 * no inner scroll container is covered by the synthetic large page, which
 * always has some (the last test here; it runs without the flag).
 *
 * Known limit, not tested: the overlay draws under the browser's top layer,
 * so outlines of instances inside an open modal <dialog> or popover are
 * hidden by it (they are still in the right place).
 */
const pages = corpusSelection(process.env.ATLAS_CORPUS);
const LARGEST_COMPONENTS = 4;
/** Rows looked through for components with an instance inside the inner scroll container. */
const ROWS_SEARCHED_FOR_INNER = 30;
const INNER_COMPONENTS = 2;
const RESIZED = { width: 1024, height: 700 };

type Step = 'initial' | 'window scroll' | 'resize' | 'inner scroll';

corpusTest.describe('alignment on corpus pages', () => {
  corpusTest.skip(
    pages.length === 0,
    'Set ATLAS_CORPUS=1 (or slugs) after `pnpm capture --list fixtures/corpus.txt --archive`.',
  );
  corpusTest.describe.configure({ timeout: 240_000 });

  for (const corpusPage of pages) {
    corpusTest(corpusPage.slug, async ({ extension }) => {
      const { page, panel } = await scanCorpusPage(extension, corpusPage);
      const probe = await OverlayProbe.attach(page);
      const rowCount = await panel.getByTestId('component-row').count();
      const largest = Array.from({ length: Math.min(LARGEST_COMPONENTS, rowCount) }, (_, index) => index);

      const report: string[] = [];
      const check = async (step: Step, components: readonly number[]) => {
        for (const index of components) {
          const { compared, instances } = await expectComponentAligned(panel, page, probe, index);
          report.push(`${step} #${index}: ${compared}/${instances}`);
        }
      };

      await check('initial', largest);
      await page.evaluate(() => {
        scrollBy(0, Math.min(1200, document.documentElement.scrollHeight / 3));
      });
      await check('window scroll', largest);
      await page.setViewportSize(RESIZED);
      await check('resize', largest);

      const container = await findInnerScrollContainer(page);
      if (!container) {
        report.push('inner scroll: no inner scroll container (covered by the synthetic page)');
      } else {
        const inside = await componentsInside(panel, container.rect, rowCount);
        await scrollInner(page, container.index);
        if (inside.length === 0) report.push('inner scroll: no listed component inside the container');
        await check('inner scroll', [...new Set([...inside, ...largest])]);
      }
      console.log(`[alignment] ${corpusPage.slug}: ${report.join('; ')}`);
    });
  }
});

test('outlines follow instances inside inner scroll containers of the synthetic large page', async ({
  extension,
}) => {
  const server = await serveFixture('large-page.html', SYNTHETIC_DIR);
  try {
    const { page, tabId } = await extension.openTab(`${server.url}?elements=5000`);
    await extension.clickToolbarIcon(page);
    const panel = await extension.openPanel(tabId, { ownWindow: true });
    await panel.getByRole('button', { name: 'Scan page' }).click();
    await expect(panel.getByTestId('component-list')).toBeVisible();
    const probe = await OverlayProbe.attach(page);
    const container = await findInnerScrollContainer(page);
    if (!container) throw new Error('large-page.html should have an inner scroll container (.feed)');
    const rowCount = await panel.getByTestId('component-row').count();
    const inside = await componentsInside(panel, container.rect, rowCount);
    expect(inside.length).toBeGreaterThan(0);

    await page.evaluate((index) => {
      document.getElementsByTagName('*')[index]?.scrollIntoView({ block: 'center' });
    }, container.index);
    for (const index of inside) await expectComponentAligned(panel, page, probe, index);
    await scrollInner(page, container.index);
    for (const index of inside) await expectComponentAligned(panel, page, probe, index);
  } finally {
    await server.close();
  }
});

interface ScrollContainer {
  /** Its index in document.getElementsByTagName('*'): the test may not mark the page's DOM. */
  index: number;
  /** Its border box in document coordinates. */
  rect: Rect;
}

/**
 * The page's main inner scroll container: a visible element other than the
 * root that scrolls vertically and has the most content. Null when there is none.
 */
function findInnerScrollContainer(page: Page): Promise<ScrollContainer | null> {
  return page.evaluate(() => {
    const all = document.getElementsByTagName('*');
    let best: { index: number; rect: [number, number, number, number]; size: number } | null = null;
    for (let index = 0; index < all.length; index++) {
      const element = all[index];
      if (!element || element === document.documentElement || element === document.body) continue;
      if (element.scrollHeight <= element.clientHeight + 40 || element.clientHeight < 100) continue;
      const { overflowY } = getComputedStyle(element);
      if (overflowY !== 'auto' && overflowY !== 'scroll') continue;
      if (!element.checkVisibility()) continue;
      const size = element.getElementsByTagName('*').length;
      if (best && best.size >= size) continue;
      const box = element.getBoundingClientRect();
      best = { index, rect: [box.x + scrollX, box.y + scrollY, box.width, box.height], size };
    }
    return best && { index: best.index, rect: best.rect };
  });
}

/** Scrolls the container down by half of what it can scroll. */
async function scrollInner(page: Page, index: number): Promise<void> {
  await page.evaluate((target) => {
    const element = document.getElementsByTagName('*')[target];
    if (element) element.scrollTop += Math.max(40, (element.scrollHeight - element.clientHeight) / 2);
  }, index);
}

/** Rows (among the first ROWS_SEARCHED_FOR_INNER) of components with an instance inside `container`. */
async function componentsInside(panel: Page, container: Rect, rowCount: number): Promise<number[]> {
  const found: number[] = [];
  const [left, top, width, height] = container;
  for (let index = 0; index < Math.min(rowCount, ROWS_SEARCHED_FOR_INNER); index++) {
    const rects = await openComponent(panel, index);
    await closeComponent(panel);
    const inside = rects.some((rect) => {
      if (!rect) return false;
      const [x, y, w, h] = rect;
      const cx = x + w / 2;
      const cy = y + h / 2;
      return cx > left && cx < left + width && cy > top && cy < top + height;
    });
    if (inside) found.push(index);
    if (found.length === INNER_COMPONENTS) break;
  }
  return found;
}
