import { test as base, expect, type Page } from '@playwright/test';
import path from 'node:path';
import { ExtensionBrowser } from './support/extension-browser';
import { FIXTURES_DIR, serveFixture } from './support/fixture-server';

// fixtures/page.html: html, head, title, body, ul, 10 li, 2 host divs, script = 18 light-DOM
// elements, plus 3 in the open shadow root. The closed root's 2 elements are invisible to extensions.
const FIXTURE_ELEMENT_COUNT = 21;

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

test('counts the elements of a page once the toolbar icon has been clicked', async ({
  extension,
  fixture,
}) => {
  const { page, tabId } = await extension.openTab(fixture.url);
  await extension.clickToolbarIcon(page);

  const panel = await extension.openPanel(tabId);
  await scan(panel);

  const result = panel.getByTestId('scan-result');
  await expect(result).toContainText(`${FIXTURE_ELEMENT_COUNT} elements in`);
  await expect(result).toContainText(/in [\d,]+(\.\d)? ms/);
  await expect(result).toContainText('1 open shadow root.');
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
