import { test as base, expect, type Page } from '@playwright/test';
import path from 'node:path';
import { ExtensionBrowser } from './support/extension-browser';
import { FIXTURES_DIR, SYNTHETIC_DIR, serveFixture } from './support/fixture-server';

// fixtures/page.html records html, body, ul, 10 li and the 2 shadow hosts (head, title and script
// are skipped), plus 3 elements in the open shadow root and 2 in the closed one: the extension
// reaches closed roots through chrome.dom.openOrClosedShadowRoot.
const FIXTURE_ELEMENT_COUNT = 20;

const test = base.extend<
  { extension: ExtensionBrowser },
  { fixture: Awaited<ReturnType<typeof serveFixture>> }
>({
  fixture: [
    // Playwright requires the destructuring pattern even when no fixtures are used.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const server = await serveFixture('page.html');
      await use(server);
      await server.close();
    },
    { scope: 'worker' },
  ],
  // eslint-disable-next-line no-empty-pattern -- same as above
  extension: async ({}, use) => {
    const extension = await ExtensionBrowser.launch();
    await use(extension);
    await extension.close();
  },
});

async function scan(panel: Page) {
  await panel.getByRole('button', { name: 'Scan page' }).click();
}

test('extracts a snapshot once the toolbar icon has been clicked, and shows its statistics', async ({
  extension,
  fixture,
}) => {
  const { page, tabId } = await extension.openTab(fixture.url);
  await extension.clickToolbarIcon(page);

  const panel = await extension.openPanel(tabId);
  await scan(panel);

  const stats = panel.getByTestId('snapshot-stats');
  await expect(panel.getByTestId('stat-elements')).toHaveText(String(FIXTURE_ELEMENT_COUNT));
  // Only repeated structure is styled here: the 10 <li>, 2 <span> and 2 <i>. No landmarks, no controls.
  await expect(panel.getByTestId('stat-styled')).toHaveText('14');
  await expect(panel.getByTestId('stat-size')).toHaveText(/^\d+ KB$/);
  await expect(panel.getByTestId('stat-timings')).toContainText(/Structure \(pass 1\)\s*[\d.,]+ ms/);
  await expect(stats).toContainText('2 shadow roots.');
});

test('scans a ~5,000-element page without a long task on the page', async ({ extension }) => {
  const server = await serveFixture('product-grid.html', SYNTHETIC_DIR);
  try {
    const { page, tabId } = await extension.openTab(server.url);
    await page.evaluate(() => {
      const scope = globalThis as typeof globalThis & { longTasks?: number[] };
      scope.longTasks = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) scope.longTasks?.push(Math.round(entry.duration));
      }).observe({ type: 'longtask' });
    });
    await extension.clickToolbarIcon(page);

    const panel = await extension.openPanel(tabId);
    await scan(panel);

    // Extraction, Zod validation and posting the 2,000-node chunks all run on the page's main thread.
    await expect(panel.getByTestId('stat-elements')).toHaveText('4,970');
    const longTasks = await page.evaluate(
      () => (globalThis as typeof globalThis & { longTasks?: number[] }).longTasks,
    );
    expect(longTasks).toEqual([]);
  } finally {
    await server.close();
  }
});

test('asks for a toolbar click when the tab was never granted', async ({ extension, fixture }) => {
  const { tabId } = await extension.openTab(fixture.url);

  const panel = await extension.openPanel(tabId);
  await scan(panel);

  await expect(panel.getByTestId('scan-error')).toHaveAttribute('data-code', 'no_access');
});

test('loses access once the tab navigates to another origin', async ({ extension, fixture }) => {
  const { page, tabId } = await extension.openTab(fixture.url);
  await extension.clickToolbarIcon(page);
  await page.goto(fixture.otherOriginUrl);
  await expect(page).toHaveTitle('Component Atlas fixture');

  const panel = await extension.openPanel(tabId);
  await scan(panel);

  await expect(panel.getByTestId('scan-error')).toHaveAttribute('data-code', 'no_access');
});

test("says it can't scan chrome:// pages", async ({ extension }) => {
  const { page, tabId } = await extension.openTab('chrome://extensions/');
  await extension.clickToolbarIcon(page);

  const panel = await extension.openPanel(tabId);
  await scan(panel);

  const error = panel.getByTestId('scan-error');
  await expect(error).toHaveAttribute('data-code', 'restricted_page');
  await expect(error).toContainText("Can't scan this page");
});

test('points to the file-access setting on file:// pages when it is off', async ({ extension: initial }) => {
  const extension = await initial.withFileAccessOff();
  try {
    const { page, tabId } = await extension.openTab(`file://${path.join(FIXTURES_DIR, 'page.html')}`);
    await extension.clickToolbarIcon(page);

    const panel = await extension.openPanel(tabId);
    await scan(panel);

    // Without file access Chrome hides file:// tabs entirely, so this is indistinguishable from no_access.
    const error = panel.getByTestId('scan-error');
    await expect(error).toHaveAttribute('data-code', 'no_access');
    await expect(error).toContainText('Allow access to file URLs');
  } finally {
    await extension.close();
  }
});
