import {
  DEFAULT_PAGES_DIR,
  NAME_VERDICTS_FILE,
  readLabels,
  readNameVerdicts,
  readPageReview,
  writeLabels,
} from '@component-atlas/atlas';
import type { ReviewItemsFile } from '@component-atlas/schema';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startLabelServer, type LabelServer } from '../server/server';

/**
 * The review workflow end to end, on scratch copies of two corpus pages and a
 * scratch items file: the committed labels and items are never touched. It
 * works one page through by keyboard (an item, a rename, undo, a split, a
 * merge, mark reviewed) and then its name verdicts, checking the files on
 * disk at each step. Each page starts as its draft: a committed page that is
 * reviewed (task 21's AI pass) gives the draft its review froze.
 */
const SLUG = 'shop-books-toscrape';
const PAGES = [SLUG, 'news-hn'] as const;
const FIXTURE_FILES = ['snapshot.json.gz', 'screenshot.jpg', 'meta.json', 'labels.json'];

const ITEMS: ReviewItemsFile = {
  reviewItemsVersion: 1,
  items: [
    {
      id: 'books-ratings',
      page: SLUG,
      kind: 'granularity',
      source: 'e2e',
      components: ['star-rating', 'product-card'],
      question: 'Is the star rating its own component?',
      why: 'A test item.',
      impact: 0.1,
    },
  ],
};

let root: string;
let pagesDir: string;
let server: LabelServer;

test.beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-review-e2e-'));
  pagesDir = path.join(root, 'pages');
  for (const slug of PAGES) {
    await fs.mkdir(path.join(pagesDir, slug), { recursive: true });
    for (const file of FIXTURE_FILES) {
      await fs.copyFile(path.join(DEFAULT_PAGES_DIR, slug, file), path.join(pagesDir, slug, file));
    }
    const review = await readPageReview(path.join(DEFAULT_PAGES_DIR, slug));
    if (review !== null) await writeLabels(path.join(pagesDir, slug), review.draft);
  }
  const reviewItemsFile = path.join(root, 'review-items.json');
  await fs.writeFile(reviewItemsFile, JSON.stringify(ITEMS));
  server = await startLabelServer({ pagesDir, port: 0, reviewItemsFile });
});

test.afterEach(async () => {
  await server.close();
  await fs.rm(root, { recursive: true, force: true });
});

const dir = () => path.join(pagesDir, SLUG);
const labelsOnDisk = async () => (await readLabels(dir()))?.labels;
const saved = (page: Page) => expect(page.getByTestId('save-state')).toHaveText('saved');

async function openPage(page: Page): Promise<void> {
  await page.goto(`${server.url}?page=${SLUG}`);
  await expect(page.getByTestId('canvas')).toBeVisible();
  await expect(page.locator('img.screenshot')).toHaveJSProperty('complete', true);
}

test('the overview lists every page and opens one by keyboard', async ({ page }) => {
  await page.goto(server.url);
  const rows = page.getByRole('table', { name: 'Pages to review' }).locator('tbody tr');
  await expect(rows).toHaveCount(PAGES.length);
  // The page with a suspected error comes first in the suggested order.
  await expect(rows.first()).toContainText(SLUG);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`page=${SLUG}`));
  await expect(page.getByTestId('entry')).toContainText('Is the star rating its own component?');
});

test('reviews a page by keyboard, then gives its name verdicts', async ({ page }) => {
  await openPage(page);
  const draft = await labelsOnDisk();
  await expect(page.getByTestId('status')).toHaveText(/draft/);
  // The engine's output stays hidden until the labels are reviewed.
  await expect(page.getByRole('button', { name: /Names/ })).toBeDisabled();
  await expect(page.locator('.box.atom, .box.outline.engine')).toHaveCount(0);

  // The item comes first, outlined; Enter keeps it.
  await expect(page.getByTestId('queue-item:books-ratings')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('outline-focus').first()).toBeAttached();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('queue-item:books-ratings')).toHaveClass(/done/);
  await saved(page);
  expect((await readPageReview(dir()))?.items).toEqual({ 'books-ratings': { outcome: 'kept', note: '' } });
  expect(await labelsOnDisk()).toEqual(draft);

  // Next: the biggest component. R renames it.
  await expect(page.getByTestId('queue-component:category-nav-item')).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('r');
  const name = page.getByLabel('Component name');
  await expect(name).toBeFocused();
  await name.fill('CategoryLink');
  await name.press('Enter');
  await saved(page);
  expect((await labelsOnDisk())?.components.map((c) => c.id)).toContain('category-link');

  // Undo puts the name back, on disk too.
  await page.keyboard.press('Meta+z');
  await saved(page);
  expect((await labelsOnDisk())?.components.map((c) => c.id)).toContain('category-nav-item');
  await page.keyboard.press('Shift+Meta+z');
  await saved(page);
  expect((await labelsOnDisk())?.components.map((c) => c.id)).toContain('category-link');

  // Split: pick the first two instances and move them to a new component.
  await page.keyboard.press('x');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('x');
  await expect(page.getByTestId('outline-selected')).toHaveCount(2);
  await page.keyboard.press('s');
  await page.getByLabel("New component's name").fill('FeaturedCategory');
  await page.getByLabel("New component's name").press('Enter');
  await saved(page);
  const afterSplit = await labelsOnDisk();
  expect(afterSplit?.components.find((c) => c.id === 'featured-category')?.instances).toHaveLength(2);
  expect(afterSplit?.components.find((c) => c.id === 'category-link')?.instances).toHaveLength(48);

  // Merge the new component back: M, type to filter, Enter.
  await page.getByTestId('queue-component:featured-category').getByRole('button').click();
  await page.keyboard.press('m');
  await page.getByLabel('Filter components').fill('CategoryLink');
  await page.getByLabel('Filter components').press('Enter');
  await saved(page);
  const afterMerge = await labelsOnDisk();
  expect(afterMerge?.components.find((c) => c.id === 'featured-category')).toBeUndefined();
  expect(afterMerge?.components.find((c) => c.id === 'category-link')?.instances).toHaveLength(50);

  // Mark reviewed with entries still open: the tool asks first.
  await page.getByLabel('Reviewer').fill('E2E Reviewer');
  await page.keyboard.press('Escape');
  page.once('dialog', (dialog) => void dialog.accept());
  await page.keyboard.press('Shift+R');
  await expect(page.getByTestId('status')).toHaveText(/reviewed by E2E Reviewer/);
  await saved(page);
  expect(await labelsOnDisk()).toMatchObject({ status: 'reviewed', reviewedBy: 'E2E Reviewer' });

  // Step 2: the engine's unmatched High components. 1 accepts the first one's name.
  await page.keyboard.press('v');
  const candidate = page.getByTestId('candidate');
  await expect(candidate).toBeVisible();
  await expect(page.getByTestId('outline-cursor').first()).toBeAttached();
  const judged = (await candidate.locator('h2').textContent())?.split(' ')[0] ?? '';
  await expect(page.getByTestId('verdict')).toHaveText('No verdict yet');
  await page.keyboard.press('1');
  await saved(page);
  const verdicts = await readNameVerdicts(dir());
  expect(verdicts).toHaveLength(1);
  expect(verdicts[0]).toMatchObject({
    verdict: 'accepted',
    name: null,
    addedAs: null,
    reviewedBy: 'E2E Reviewer',
    component: { name: judged },
  });

  // L adds the judged component to the labels in one step; the page stays reviewed.
  await page
    .getByTestId(`candidate-${verdicts[0]?.component.id ?? ''}`)
    .getByRole('button')
    .click();
  await page.keyboard.press('l');
  await expect(page.getByRole('status')).toContainText('added to the labels');
  await saved(page);
  const [added] = await readNameVerdicts(dir());
  expect(added?.addedAs).not.toBeNull();
  const labels = await labelsOnDisk();
  expect(labels?.status).toBe('reviewed');
  expect(labels?.components.find((c) => c.id === added?.addedAs)?.instances).toEqual(
    added?.component.instances,
  );

  // Back in the overview, the page shows as done or with names left, never as a draft.
  await page.keyboard.press('g');
  await expect(page.getByRole('table', { name: 'Pages to review' })).toContainText(/done|names/);
});

test('a person signs over an AI review, which then reads as theirs', async ({ page }) => {
  const draft = await labelsOnDisk();
  if (draft === undefined) throw new Error('no labels');
  await writeLabels(dir(), {
    ...draft,
    status: 'reviewed',
    reviewedBy: 'Claude (AI pass)',
    reviewerKind: 'ai',
  });
  await openPage(page);
  await expect(page.getByTestId('status')).toHaveText('reviewed by Claude (AI pass) (AI review)');

  await page.getByLabel('Reviewer').fill('E2E Reviewer');
  await page.keyboard.press('Escape');
  page.once('dialog', (dialog) => void dialog.accept());
  const markReviewed = page.getByRole('button', { name: /Mark reviewed/ });
  await expect(markReviewed).toBeEnabled();
  await markReviewed.click();
  await expect(page.getByTestId('status')).toHaveText('reviewed by E2E Reviewer');
  await saved(page);
  const signed = await labelsOnDisk();
  expect(signed).toMatchObject({ status: 'reviewed', reviewedBy: 'E2E Reviewer' });
  expect(signed?.reviewerKind).toBe('human');
  await expect(markReviewed).toBeDisabled();
});

test('refuses verdicts while the labels are a draft', async ({ page }) => {
  await page.goto(`${server.url}?page=${SLUG}&step=names`);
  await expect(page.getByText('Name verdicts come after the labels')).toBeVisible();
  await expect(page.getByTestId('candidate')).toHaveCount(0);
  // The server refuses the engine's names too, whatever the app does.
  const response = await page.request.get(`${server.url}api/pages/${SLUG}/names`);
  expect(response.status()).toBe(409);
  await expect(fs.access(path.join(dir(), NAME_VERDICTS_FILE))).rejects.toThrow();
});
