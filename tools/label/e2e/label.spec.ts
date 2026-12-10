import { DEFAULT_PAGES_DIR, loadFixture, readLabels } from '@component-atlas/atlas';
import type { Snapshot } from '@component-atlas/schema';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startLabelServer, type LabelServer } from '../server/server';

/**
 * `pnpm label` end to end: the real server and app on scratch copies of
 * corpus pages, so the committed labels are never touched. The test labels a
 * product grid by click, keyboard and box-select, saves, marks the page
 * reviewed, and checks labels.json on disk each time.
 */
const PAGES = ['shop-books-toscrape', 'docs-python'] as const;
const FIXTURE_FILES = ['snapshot.json.gz', 'screenshot.jpg', 'meta.json'];

let pagesDir: string;
let server: LabelServer;
const snapshots = new Map<string, Snapshot>();

test.beforeAll(async () => {
  pagesDir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-label-e2e-'));
  for (const slug of PAGES) {
    await fs.mkdir(path.join(pagesDir, slug));
    for (const file of FIXTURE_FILES) {
      await fs.copyFile(path.join(DEFAULT_PAGES_DIR, slug, file), path.join(pagesDir, slug, file));
    }
    snapshots.set(slug, (await loadFixture(path.join(pagesDir, slug))).snapshot);
  }
  server = await startLabelServer({ pagesDir, port: 0, reviewItemsFile: await noReviewItems(pagesDir) });
});

test.afterAll(async () => {
  await server.close();
  await fs.rm(pagesDir, { recursive: true, force: true });
});

/** The review needs an items file; these tests are about the editor, so it lists none. */
async function noReviewItems(dir: string): Promise<string> {
  const file = path.join(dir, 'review-items.json');
  await fs.writeFile(file, JSON.stringify({ reviewItemsVersion: 1, items: [] }));
  return file;
}

const nodesWithClass = (slug: string, className: string) =>
  snapshots.get(slug)?.nodes.filter((node) => node.classes.includes(className)) ?? [];

/** A document point's position on screen; with `scroll`, first scrolls it near the top of the view. */
async function screenPoint(
  page: Page,
  docX: number,
  docY: number,
  scroll = true,
): Promise<{ x: number; y: number }> {
  const canvas = page.getByTestId('canvas');
  const width = (await canvas.boundingBox())?.width ?? 0;
  const scale = width / 1440;
  if (scroll) {
    await page.locator('.scroller').evaluate(
      (el, top) => {
        el.scrollTo({ top });
      },
      Math.max(0, docY * scale - 200),
    );
  }
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas not rendered');
  return { x: box.x + docX * scale, y: box.y + docY * scale };
}

async function open(page: Page, slug: string): Promise<void> {
  await page.goto(`${server.url}?view=edit&page=${slug}`);
  await expect(page.getByTestId('canvas')).toBeVisible();
  await expect(page.locator('img.screenshot')).toHaveJSProperty('complete', true);
}

test('labels a product grid, saves it and marks it reviewed', async ({ page }) => {
  await open(page, 'shop-books-toscrape');
  await expect(page.getByRole('status')).toHaveText('No labels.json yet: the first save creates it.');
  await expect(page.getByTestId('status')).toHaveText('draft');
  // The engine's atoms stay hidden until asked for, so labels are made from the page alone.
  await expect(page.locator('.box.atom')).toHaveCount(0);

  const cards = nodesWithClass('shop-books-toscrape', 'product_pod');
  const [first] = cards;
  if (!first) throw new Error('fixture has no product cards');

  // Keyboard: go to the first card by node index and add it; that starts a component, ready to rename.
  await page.keyboard.press('g');
  await page.getByLabel('Go to node').fill(String(first.id));
  await page.getByLabel('Go to node').press('Enter');
  await expect(page.getByTestId('inspector')).toContainText(`#${first.id} article`);
  await expect(page.getByTestId('inspector')).toContainText('product_pod');
  await page.getByLabel('Go to node').blur();
  await page.keyboard.press(' ');
  const name = page.getByLabel('Component name');
  await expect(name).toBeFocused();
  await name.fill('ProductCard');
  await name.press('Enter');
  await page.getByLabel('Category').selectOption('card');

  // Box-select: a shift-drag around the first row adds every box like the anchored card.
  const row = cards.filter((node) => node.rect[1] === first.rect[1]);
  const [x, y, , h] = first.rect;
  const right = Math.max(...row.map((node) => node.rect[0] + node.rect[2]));
  const start = await screenPoint(page, x - 10, y - 10);
  const end = await screenPoint(page, right + 10, y + h + 10, false);
  await page.keyboard.down('Shift');
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up('Shift');

  await expect(page.getByTestId('component-product-card')).toContainText(`×${row.length}`);

  // Click: a card in the next row, picked at a point inside it but outside its parts.
  const below = cards.find((node) => node.rect[1] > first.rect[1]);
  if (!below) throw new Error('fixture has one row of cards');
  const point = await screenPoint(page, below.rect[0] + 3, below.rect[1] + 170);
  await page.mouse.move(point.x, point.y);
  await expect(page.getByTestId('inspector')).toContainText(`#${below.id} article`);
  await page.mouse.click(point.x, point.y);
  await expect(page.getByTestId('component-product-card')).toContainText(`×${row.length + 1}`);

  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('saved');
  const saved = await readLabels(path.join(pagesDir, 'shop-books-toscrape'));
  expect(saved?.labels.status).toBe('draft');
  expect(saved?.labels.components).toEqual([
    {
      id: 'product-card',
      name: 'ProductCard',
      synonyms: [],
      category: 'card',
      instances: [...row.map((node) => node.id), below.id].sort((a, b) => a - b),
    },
  ]);

  await page.getByLabel('Reviewer').fill('E2E Reviewer');
  await page.getByRole('button', { name: /Mark reviewed/ }).click();
  await expect(page.getByTestId('status')).toHaveText('reviewed by E2E Reviewer');
  await expect(page.getByTestId('save-state')).toHaveText('saved');
  const reviewed = await readLabels(path.join(pagesDir, 'shop-books-toscrape'));
  expect(reviewed?.labels).toMatchObject({ status: 'reviewed', reviewedBy: 'E2E Reviewer' });

  // The engine's overlay is shown only once the labels are reviewed, so it cannot steer them.
  await page.keyboard.press('a');
  await expect(page.locator('.box.atom').first()).toBeAttached();

  // Reloading shows what is on disk.
  await page.reload();
  await expect(page.getByTestId('status')).toHaveText('reviewed by E2E Reviewer');
  await expect(page.getByTestId('component-product-card')).toContainText(`×${row.length + 1}`);
});

test('labels a node below the screenshot cut', async ({ page }) => {
  await open(page, 'docs-python');
  const snapshot = snapshots.get('docs-python');
  const footer = snapshot?.nodes.find((node) => node.classes.includes('footer'));
  if (!footer) throw new Error('fixture has no footer');
  expect(footer.rect[1]).toBeGreaterThan(10_000);
  await expect(page.locator('.below-cut')).toBeVisible();

  await page.keyboard.press('g');
  await page.getByLabel('Go to node').fill(String(footer.id));
  await page.getByLabel('Go to node').press('Enter');
  await page.getByLabel('Go to node').blur();
  await page.keyboard.press(' ');
  await page.getByLabel('Component name').fill('Footer');
  await page.getByLabel('Component name').press('Enter');

  // The box is drawn from the snapshot rect, over the hatched area with no screenshot.
  const label = page.locator(`.box.label[data-node="${footer.id}"]`);
  await expect(label).toBeAttached();
  const top = await label.evaluate((el) => parseFloat((el as HTMLElement).style.top));
  const cut = await page.locator('.below-cut').evaluate((el) => parseFloat((el as HTMLElement).style.top));
  expect(top).toBeGreaterThan(cut);

  await page.getByRole('button', { name: /Save/ }).click();
  await expect(page.getByTestId('save-state')).toHaveText('saved');
  const saved = await readLabels(path.join(pagesDir, 'docs-python'));
  expect(saved?.labels.components.map((c) => [c.name, c.instances])).toEqual([['Footer', [footer.id]]]);
});
