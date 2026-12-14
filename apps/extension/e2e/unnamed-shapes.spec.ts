import type { Page } from '@playwright/test';
import { serveFixture } from './support/fixture-server';
import { collectErrors, expect, test } from './support/test';

let server: Awaited<ReturnType<typeof serveFixture>>;
test.beforeAll(async () => {
  server = await serveFixture('unnamed-shapes.html');
});
test.afterAll(async () => {
  await server.close();
});

const names = (panel: Page) => panel.getByTestId('component-name').allTextContents();

test('collapses unnamed shapes into a labelled group that opens, is searched, and gives up a renamed shape', async ({
  extension,
}) => {
  const { page, tabId } = await extension.openTab(server.url);
  await extension.clickToolbarIcon(page);
  const panel = await extension.openPanel(tabId);
  const errors = collectErrors(panel);
  await panel.getByRole('button', { name: 'Scan page' }).click();
  await expect(panel.getByTestId('component-list')).toBeVisible();

  // By default the main list holds the named card, and the group only its count.
  const group = panel.getByTestId('unnamed-group');
  const toggle = group.getByRole('button', { name: /Unnamed shapes/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(group.getByTestId('unnamed-count')).toHaveText('1');
  expect(await names(panel)).toContain('ProductCard');
  const main = await names(panel);
  expect(main).not.toContain('Block');

  // Opened, the shape is listed below the main list; closed again, it is not.
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel.getByTestId('component-name')).toHaveCount(main.length + 1);
  const shapeName = (await names(panel)).at(-1) ?? '';
  expect(main).not.toContain(shapeName);
  await toggle.click();
  await expect(panel.getByTestId('component-name')).toHaveCount(main.length);

  // A search reaches the group without opening it by hand.
  const search = panel.getByRole('searchbox', { name: 'Search components' });
  await search.fill(shapeName);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const row = panel.getByTestId('component-row').filter({ hasText: shapeName });
  await expect(row).toHaveCount(1);

  // Naming it is the user's judgement: it moves to the main list and the group goes.
  await row.getByRole('button', { name: /^Open/ }).click();
  const detail = panel.getByTestId('component-detail');
  await detail.getByTestId('rename').click();
  await detail.getByTestId('rename-input').fill('StatStrip');
  await detail.getByTestId('rename-save').click();
  await expect(detail.getByTestId('detail-name')).toHaveText('StatStrip');
  await panel.keyboard.press('Escape');
  await search.fill('');
  await expect(group).toHaveCount(0);
  expect(await names(panel)).toContain('StatStrip');
  expect(errors).toEqual([]);
});
