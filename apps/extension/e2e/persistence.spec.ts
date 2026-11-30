import { inventoryExportSchema } from '@component-atlas/schema';
import type { Page } from '@playwright/test';
import fs from 'node:fs';
import type { ExtensionBrowser } from './support/extension-browser';
import { serveFixture } from './support/fixture-server';
import { OverlayProbe } from './support/overlay-probe';
import { collectErrors, expect, test } from './support/test';

let server: Awaited<ReturnType<typeof serveFixture>>;
test.beforeAll(async () => {
  server = await serveFixture('overlay.html');
});
test.afterAll(async () => {
  await server.close();
});

/** Opens the fixture with access granted, then the panel. */
async function openFixture(extension: ExtensionBrowser) {
  const { page, tabId } = await extension.openTab(server.url);
  await extension.clickToolbarIcon(page);
  const panel = await openPanel(extension, tabId);
  return { page, tabId, panel };
}

async function openPanel(extension: ExtensionBrowser, tabId: number) {
  const panel = await extension.openPanel(tabId);
  const errors = collectErrors(panel);
  return Object.assign(panel, { errors });
}

async function scan(panel: Page) {
  await panel.getByRole('button', { name: 'Scan page' }).click();
  await expect(panel.getByTestId('component-list')).toBeVisible();
  await expect(panel.getByTestId('saved-scan')).toBeHidden();
}

async function openComponent(panel: Page, query: string) {
  await panel.getByRole('searchbox', { name: 'Search components' }).fill(query);
  const row = panel.getByTestId('component-row');
  await expect(row).toHaveCount(1);
  await row.getByRole('button', { name: /^Open/ }).click();
  return panel.getByTestId('component-detail');
}

async function rename(panel: Page, query: string, name: string) {
  const detail = await openComponent(panel, query);
  await detail.getByTestId('rename').click();
  await detail.getByTestId('rename-input').fill(name);
  await detail.getByTestId('rename-save').click();
  await expect(detail.getByTestId('detail-name')).toHaveText(name);
  await panel.keyboard.press('Escape');
}

test('a rename survives closing the panel, reopening it and rescanning', async ({ extension }) => {
  const { tabId, panel } = await openFixture(extension);
  await scan(panel);
  await rename(panel, 'product-card', 'ShopTile');
  await panel.getByRole('searchbox', { name: 'Search components' }).fill('');
  const tile = panel.getByTestId('component-row').filter({ hasText: 'ShopTile' });
  await expect(tile.getByTestId('edited')).toBeVisible();
  expect(panel.errors).toEqual([]);
  await panel.close();

  // Reopened, the panel shows the saved scan with the rename, read-only, until a scan.
  const reopened = await openPanel(extension, tabId);
  await expect(reopened.getByTestId('saved-scan')).toHaveAttribute('data-outlines', 'unknown');
  await expect(reopened.getByTestId('component-name').filter({ hasText: 'ShopTile' })).toHaveCount(1);
  const saved = await openComponent(reopened, 'ShopTile');
  await expect(saved.getByTestId('rename')).toHaveCount(0); // read-only
  await expect(saved.getByTestId('instance').first()).toContainText('not on the live page');
  await reopened.keyboard.press('Escape');

  // A new scan of the page takes the override back, by the component's id.
  await scan(reopened);
  const detail = await openComponent(reopened, 'ShopTile');
  await expect(detail.getByTestId('name-evidence')).toHaveText('Renamed by you; it was ProductCard.');
  await expect(reopened.getByTestId('override-count')).toHaveText('1 override');
  await expect(reopened.getByTestId('unmatched-overrides')).toHaveCount(0);
  expect(reopened.errors).toEqual([]);
});

test('exports the inventory as JSON that validates, byte for byte the same each time, and as Markdown', async ({
  extension,
}) => {
  const { panel } = await openFixture(extension);
  await scan(panel);
  await rename(panel, 'product-card', 'ShopTile');
  await panel.getByRole('searchbox', { name: 'Search components' }).fill('');

  const download = async (testId: string) => {
    const [file] = await Promise.all([panel.waitForEvent('download'), panel.getByTestId(testId).click()]);
    const path = await file.path();
    return { name: file.suggestedFilename(), text: fs.readFileSync(path, 'utf8') };
  };
  const json = await download('export-json');
  // The page (host and path) and the scan's time; the fixture is served at the root.
  expect(json.name).toMatch(/^component-atlas-127\.0\.0\.1-\d+-\d{8}T\d{6}Z\.json$/);
  const exported = inventoryExportSchema.parse(JSON.parse(json.text));
  expect(exported.schemaVersion).toBe(1);
  expect(exported.page).toMatchObject({
    url: `${new URL(server.url).origin}/`,
    origin: new URL(server.url).origin,
  });
  expect(exported.components.find(({ name }) => name === 'ShopTile')).toMatchObject({
    nameSource: 'user',
    edits: ['renamed'],
    category: 'card',
    instanceCount: 24,
  });
  expect((await download('export-json')).text).toBe(json.text);

  const markdown = await download('export-markdown');
  expect(markdown.name).toMatch(/\.md$/);
  expect(markdown.text).toContain('# Component inventory: ');
  expect(markdown.text).toContain('### ShopTile');
  expect(panel.errors).toEqual([]);
});

test('hiding a component takes it out of the list until it is shown again or the hide is undone', async ({
  extension,
}) => {
  const { panel } = await openFixture(extension);
  await scan(panel);
  const rows = panel.getByTestId('component-row');
  const before = await rows.count();

  const detail = await openComponent(panel, 'product-card');
  await detail.getByTestId('hide').click();
  await panel.keyboard.press('Escape');
  await panel.getByRole('searchbox', { name: 'Search components' }).fill('');
  await expect(rows).toHaveCount(before - 1);
  await expect(panel.getByTestId('show-hidden')).toHaveText('Hidden 1');

  await panel.getByTestId('show-hidden').click();
  await expect(rows).toHaveCount(before);
  await panel.getByTestId('show-hidden').click();

  await panel.getByTestId('undo-override').click();
  await expect(rows).toHaveCount(before);
  await expect(panel.getByTestId('overrides')).toHaveCount(0);
});

test('lists saved scans, opens one read-only and outlines it only while the live page matches, deletes scans and clears the site', async ({
  extension,
}) => {
  const { page, panel } = await openFixture(extension);
  await scan(panel);
  await scan(panel);
  const probe = await OverlayProbe.attach(page);

  await panel.getByTestId('history-toggle').click();
  const scans = panel.getByTestId('page-scans').getByTestId('history-scan');
  await expect(scans).toHaveCount(2);
  await expect(scans.first().getByTestId('open-scan')).toHaveText('Shown');

  // The older scan has the same snapshot as the live one: its instances can be outlined.
  await scans.nth(1).getByTestId('open-scan').click();
  await expect(panel.getByTestId('saved-scan')).toHaveAttribute('data-outlines', 'live');
  const detail = await openComponent(panel, 'product-card');
  await expect(detail.getByTestId('rename')).toHaveCount(0);
  await probe.expectAligned('focus', '.product-card');
  await panel.keyboard.press('Escape');

  // Once the page changes and is rescanned, the old scan no longer matches it.
  await page.evaluate(() => {
    document.body.append(Object.assign(document.createElement('p'), { textContent: 'A change' }));
  });
  await scan(panel);
  await panel.getByTestId('history-toggle').click();
  await expect(scans).toHaveCount(3);
  await scans.nth(2).getByTestId('open-scan').click();
  await expect(panel.getByTestId('saved-scan')).toHaveAttribute('data-outlines', 'changed');
  const stale = await openComponent(panel, 'product-card');
  await expect(stale.getByTestId('instance').first()).toContainText('not on the live page');
  await panel.keyboard.press('Escape');
  await panel.getByRole('button', { name: 'Back to the live scan' }).click();
  await expect(panel.getByTestId('saved-scan')).toBeHidden();

  await panel.getByTestId('history-toggle').click();
  await scans.nth(2).getByTestId('delete-scan').click();
  await expect(scans).toHaveCount(2);
  await panel.getByTestId('clear-site').click();
  await panel.getByTestId('confirm-clear-site').click();
  await expect(scans).toHaveCount(0);
  await expect(panel.getByTestId('history')).toContainText('No saved scans yet.');
  expect(panel.errors).toEqual([]);
});
