import type { Page } from '@playwright/test';
import fs from 'node:fs';
import type { ExtensionBrowser } from './support/extension-browser';
import { serveFixture } from './support/fixture-server';
import { parsePublishedExport } from './support/published-schema';
import { collectErrors, expect, test } from './support/test';

/*
 * The panel runs in a normal tab here (Playwright cannot drive the side
 * panel), in the same window as the page. captureVisibleTab captures the tab
 * showing in the window, so the tests bring the page to the front to capture.
 * Playwright's emulated viewport (1280x720) is larger than what headless
 * Chromium captures in a window that size beside the side panel, so the fixed
 * toolbar at the bottom right is not in the captured area unless the window
 * is fitted to the viewport (as corpus pages are): only the test that fits it
 * expects the toolbar's thumbnail.
 */

let server: Awaited<ReturnType<typeof serveFixture>>;
test.beforeAll(async () => {
  server = await serveFixture('overlay.html');
});
test.afterAll(async () => {
  await server.close();
});

async function scanFixture(extension: ExtensionBrowser) {
  const { page, tabId } = await extension.openTab(server.url);
  await extension.clickToolbarIcon(page);
  const panel = await openPanel(extension, tabId);
  await panel.getByRole('button', { name: 'Scan page' }).click();
  await expect(panel.getByTestId('component-list')).toBeVisible();
  return { page, tabId, panel };
}

async function openPanel(extension: ExtensionBrowser, tabId: number) {
  const panel = await extension.openPanel(tabId);
  return Object.assign(panel, { errors: collectErrors(panel) });
}

const row = (panel: Page, name: string) =>
  panel
    .getByTestId('component-row')
    .filter({ has: panel.getByTestId('component-name').getByText(name, { exact: true }) });

/** The row's thumbnail image, once it has one: decoded, with real pixels. */
async function expectThumbnail(panel: Page, name: string) {
  const image = row(panel, name).getByTestId('thumbnail').locator('img');
  await expect(image).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  return image;
}

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

test('captures the components in view without scrolling, and the rest as the user scrolls', async ({
  extension,
}) => {
  const { page, panel } = await scanFixture(extension);

  // The panel's own tab is in front, so the page cannot be captured: every row says why.
  await expect(row(panel, 'ProductCard').getByTestId('thumbnail-placeholder')).toHaveAttribute(
    'data-reason',
    'tab_hidden',
  );

  await page.bringToFront();
  await expectThumbnail(panel, 'ProductCard');
  await expectThumbnail(panel, 'Header');
  expect(await scrollY(page)).toBe(0);
  // The tags list (pills, so Badge) is far below the fold: it waits.
  await expect(row(panel, 'Badge').getByTestId('thumbnail-placeholder')).toHaveAttribute(
    'data-reason',
    'pending',
  );

  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  await expectThumbnail(panel, 'Badge');

  // The detail view shows it large, and a slot for each variant; clicking it scrolls to the instance.
  await panel.getByRole('searchbox', { name: 'Search components' }).fill('product-card');
  await row(panel, 'ProductCard').getByRole('button', { name: /^Open/ }).click();
  const detail = panel.getByTestId('component-detail');
  const large = detail.locator('.thumb--detail');
  await expect(large).toHaveAttribute('data-testid', 'thumbnail');
  await expect(detail.getByTestId('variant').locator('.thumb')).toHaveCount(2);
  const bottom = await scrollY(page);
  await large.click();
  await expect.poll(() => scrollY(page)).toBeLessThan(bottom);
  expect(panel.errors).toEqual([]);
});

test('"Capture all" scrolls through the page, reports progress, restores the scroll position and exports', async ({
  extension,
}) => {
  const { page, panel } = await scanFixture(extension);
  await page.bringToFront();
  await page.evaluate(() => {
    window.scrollTo(0, 333);
  });
  await expectThumbnail(panel, 'ProductCard');
  await panel.evaluate(() => {
    const longTasks: number[] = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) longTasks.push(entry.duration);
    }).observe({ type: 'longtask' });
    Object.assign(window, { longTasks });
  });

  await panel.getByTestId('capture-all').click();
  await expect(panel.getByTestId('capture-progress')).toContainText(/Capturing \d+\/\d+/);
  await expect(panel.getByTestId('capture-all')).toBeVisible({ timeout: 30_000 });

  expect(await scrollY(page)).toBe(333);
  for (const name of ['ProductCard', 'Header', 'AddButton', 'NavLink', 'FeedRow', 'Badge'])
    await expectThumbnail(panel, name);
  // The fixed toolbar is never in the captured area, so not every thumbnail was taken: no notice for that.
  await expect(panel.getByTestId('capture-all-shortfall')).toHaveCount(0);
  const longTasks = await panel.evaluate(() => (window as unknown as { longTasks: number[] }).longTasks);
  expect(longTasks).toEqual([]);

  const download = async () => {
    const [file] = await Promise.all([
      panel.waitForEvent('download'),
      panel.getByTestId('export-json').click(),
    ]);
    return parsePublishedExport(fs.readFileSync(await file.path(), 'utf8'));
  };
  const plain = await download();
  expect(plain).toMatchObject({ schemaVersion: 2, thumbnails: false });
  expect(plain.components.some((component) => 'thumbnail' in component)).toBe(false);

  await panel.getByTestId('export-thumbnails').check();
  const withImages = await download();
  expect(withImages.thumbnails).toBe(true);
  const card = withImages.components.find(({ name }) => name === 'ProductCard');
  expect(card?.thumbnail?.dataUri).toMatch(/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/);
  expect(panel.errors).toEqual([]);
});

test('"Capture all" captures to the corners of a viewport the window shows whole, as Chrome shows it to users', async ({
  extension,
}) => {
  const { page, panel } = await scanFixture(extension);
  await extension.fitWindowToViewport(page);
  await page.bringToFront();

  await panel.getByTestId('capture-all').click();
  await expect(panel.getByTestId('capture-all')).toBeVisible({ timeout: 30_000 });
  // Fixed at the bottom right: outside what a window the viewport's size shows beside the side panel.
  // Found by its class: its name (`Button`, or `ToolbarButton` when another component claims
  // `Button`) depends on what else the page lists.
  await panel.getByRole('searchbox', { name: 'Search components' }).fill('toolbar-btn');
  await expect(panel.getByTestId('component-row')).toHaveCount(1);
  await expectThumbnail(panel, 'Button');
  expect(panel.errors).toEqual([]);
});

test('"Capture all" under a dialog that covers the page says why it captured nothing, until the dialog goes', async ({
  extension,
}) => {
  const { page, panel } = await scanFixture(extension);
  // A region or cookie dialog, as many real sites show on arrival: it covers every instance.
  await page.evaluate(() => {
    const cover = Object.assign(document.createElement('div'), { id: 'region-dialog' });
    cover.style.cssText = 'position: fixed; inset: 0; z-index: 2147483646; background: #fff;';
    document.body.append(cover);
  });
  await page.bringToFront();

  await panel.getByTestId('capture-all').click();
  await expect(panel.getByTestId('capture-all')).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByTestId('capture-all-shortfall')).toContainText(
    /Capture all could not capture any of the \d+ missing thumbnails.*Most were covered by another element: if a dialog or banner covers the page, close it/,
  );
  await expect(row(panel, 'ProductCard').getByTestId('thumbnail-placeholder')).toHaveAttribute(
    'data-reason',
    'not_visible',
  );

  await page.evaluate(() => {
    document.getElementById('region-dialog')?.remove();
    window.scrollBy(0, 1);
  });
  await expectThumbnail(panel, 'ProductCard');
  await expect(panel.getByTestId('capture-all-shortfall')).toHaveCount(0);
  expect(panel.errors).toEqual([]);
});

test('a past scan shows its stored thumbnails after the panel restarts', async ({ extension }) => {
  const { page, tabId, panel } = await scanFixture(extension);
  await page.bringToFront();
  const captured = await expectThumbnail(panel, 'ProductCard');
  const source = await captured.getAttribute('src');
  // Thumbnails are saved after the scan; wait until they are in IndexedDB before closing the panel.
  await expect
    .poll(() =>
      panel.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const open = indexedDB.open('component-atlas');
            open.onsuccess = () => {
              const count = open.result.transaction('thumbnails').objectStore('thumbnails').count();
              count.onsuccess = () => {
                resolve(count.result);
                open.result.close();
              };
            };
          }),
      ),
    )
    .toBeGreaterThan(0);
  await panel.close();

  const reopened = await openPanel(extension, tabId);
  await expect(reopened.getByTestId('saved-scan')).toBeVisible();
  const stored = await expectThumbnail(reopened, 'ProductCard');
  expect(await stored.getAttribute('src')).toBe(source);
  // Never captured (below the fold), and a saved scan captures nothing.
  await expect(row(reopened, 'Badge').getByTestId('thumbnail-placeholder')).toHaveAttribute(
    'data-reason',
    'not_captured',
  );
  await expect(reopened.getByTestId('capture-all')).toHaveCount(0);
  expect(reopened.errors).toEqual([]);
});

test('once the tab shows a protected page, missing thumbnails say why instead of staying blank', async ({
  extension,
}) => {
  const { page, panel } = await scanFixture(extension);
  await page.bringToFront();
  await expectThumbnail(panel, 'ProductCard');

  await page.goto('chrome://version');
  await expect(panel.getByTestId('page-gone')).toBeVisible();
  await expect(row(panel, 'Badge').getByTestId('thumbnail-placeholder')).toHaveAttribute(
    'data-reason',
    'page_gone',
  );
  await expect(row(panel, 'Badge').getByTestId('thumbnail-placeholder')).toHaveAttribute(
    'title',
    /scan again/,
  );
  await expectThumbnail(panel, 'ProductCard'); // what was captured stays
  await expect(panel.getByTestId('capture-all')).toHaveCount(0);
  expect(panel.errors).toEqual([]);
});
