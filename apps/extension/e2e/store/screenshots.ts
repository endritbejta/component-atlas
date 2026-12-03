// `pnpm store:screenshots`: the Chrome Web Store screenshots, reproducibly, from the built extension.
import { chromium, type Browser, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ExtensionBrowser } from '../support/extension-browser';
import { SYNTHETIC_DIR, serveFixture } from '../support/fixture-server';

/** Where the screenshots go: next to the store zip, and git-ignored with it. */
const SCREENSHOT_DIR = path.resolve(import.meta.dirname, '../../.output/store-screenshots');

/** The store's screenshot size. */
const SCREEN = { width: 1280, height: 800 } as const;
/** About Chrome's default side panel width; the page gets the rest of the window. */
const PANEL_WIDTH = 400;
const PAGE_VIEWPORT = { width: SCREEN.width - PANEL_WIDTH, height: SCREEN.height } as const;

/**
 * Our own generated storefront (fixtures/synthetic/large-page.html, seeded, so
 * every run builds the same DOM), never a real site: no third-party brand,
 * product or person can appear in a listing image.
 */
const PAGE_FILE = 'large-page.html';
const PAGE_QUERY = '?elements=2000';
/** The component each scene highlights or opens. */
const FEATURED_COMPONENT = 'ProductCard';
/** Row thumbnails to wait for before the inventory counts as shown. */
const THUMBNAILS_IN_VIEW = 12;
const TIMEOUT_MS = 30_000;

class StoreScreenshotError extends Error {
  override readonly name = 'StoreScreenshotError';
}

/** One screenshot: how to bring the page and the panel into the state it shows. */
interface Scene {
  readonly file: string;
  readonly shows: string;
  readonly stage: (panel: Page) => Promise<void>;
}

const row = (panel: Page, name: string) =>
  panel
    .getByTestId('component-row')
    .filter({ has: panel.getByTestId('component-name').getByText(name, { exact: true }) });

/**
 * Captures every component's thumbnail with "Capture all" (which scrolls the
 * page and back), then waits for the first rows' images to decode, so the
 * list shows thumbnails rather than placeholders still pending.
 */
async function captureThumbnails(panel: Page): Promise<void> {
  await panel.getByTestId('capture-all').click();
  await panel.getByTestId('capture-progress').waitFor({ timeout: TIMEOUT_MS });
  await panel.getByTestId('capture-all').waitFor({ timeout: TIMEOUT_MS });
  await panel.waitForFunction(
    (wanted) =>
      [...document.querySelectorAll<HTMLImageElement>('[data-testid="thumbnail"] img')].filter(
        (image) => image.complete && image.naturalWidth > 0,
      ).length >= wanted,
    THUMBNAILS_IN_VIEW,
    { timeout: TIMEOUT_MS },
  );
}

/** In order: each scene starts from the state the one before left. */
const SCENES: readonly Scene[] = [
  {
    file: '1-inventory.png',
    shows: 'the inventory after a scan, with thumbnails, names, categories and counts',
    stage: captureThumbnails,
  },
  {
    file: '2-highlight.png',
    shows: `every ${FEATURED_COMPONENT} outlined on the page, pinned from the list`,
    stage: async (panel) => {
      const featured = row(panel, FEATURED_COMPONENT);
      await featured.click();
      await featured.and(panel.locator('.pinned')).waitFor({ timeout: TIMEOUT_MS });
    },
  },
  {
    file: '3-detail.png',
    shows: `the ${FEATURED_COMPONENT} detail view: thumbnail, why this name, variants and parts`,
    stage: async (panel) => {
      await panel.getByRole('button', { name: `Open ${FEATURED_COMPONENT}` }).click();
      const detail = panel.getByTestId('component-detail');
      await detail.waitFor({ timeout: TIMEOUT_MS });
      await detail.locator('[data-testid="thumbnail"] img').first().waitFor({ timeout: TIMEOUT_MS });
    },
  },
];

/** Lets the overlay and the panel finish painting after a scene's last change. */
const SETTLE_MS = 500;

/**
 * Puts the page and the panel side by side in one store-sized image, as
 * Chrome shows them, with the panel's border. Composed in a plain browser
 * page, so the result is pixel-exact and needs no image library.
 */
async function compose(composer: Browser, pageShot: Buffer, panelShot: Buffer): Promise<Buffer> {
  const sheet = await composer.newPage({ viewport: SCREEN, deviceScaleFactor: 1 });
  try {
    const image = (png: Buffer) => `data:image/png;base64,${png.toString('base64')}`;
    await sheet.setContent(`
      <style>
        body { margin: 0; display: flex; background: #fff; }
        img { display: block; height: ${SCREEN.height}px; }
        .panel { border-left: 1px solid #c7c7cc; box-sizing: border-box; }
      </style>
      <img src="${image(pageShot)}" width="${PAGE_VIEWPORT.width}" />
      <img class="panel" src="${image(panelShot)}" width="${PANEL_WIDTH}" />`);
    await sheet.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
    return await sheet.screenshot();
  } finally {
    await sheet.close();
  }
}

async function takeScreenshots(): Promise<string[]> {
  const server = await serveFixture(PAGE_FILE, SYNTHETIC_DIR);
  const extension = await ExtensionBrowser.launch(undefined, { viewport: PAGE_VIEWPORT });
  const composer = await chromium.launch();
  try {
    const { page, tabId } = await extension.openTab(`${server.url}${PAGE_QUERY}`);
    await extension.clickToolbarIcon(page);
    // Its own window keeps the page the visible tab: thumbnails need it on screen.
    const panel = await extension.openPanel(tabId, { ownWindow: true });
    await panel.setViewportSize({ width: PANEL_WIDTH, height: SCREEN.height });
    await panel.getByRole('button', { name: 'Scan page' }).click();
    await panel.getByTestId('component-list').waitFor({ timeout: TIMEOUT_MS });
    if ((await row(panel, FEATURED_COMPONENT).count()) !== 1)
      throw new StoreScreenshotError(
        `The scan found no single ${FEATURED_COMPONENT}: update FEATURED_COMPONENT.`,
      );

    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    const written: string[] = [];
    for (const scene of SCENES) {
      await scene.stage(panel);
      await panel.waitForTimeout(SETTLE_MS);
      const shot = await compose(composer, await page.screenshot(), await panel.screenshot());
      const file = path.join(SCREENSHOT_DIR, scene.file);
      fs.writeFileSync(file, shot);
      written.push(`${path.relative(process.cwd(), file)}: ${scene.shows}`);
    }
    return written;
  } finally {
    await composer.close();
    await extension.close();
    await server.close();
  }
}

async function main(): Promise<number> {
  try {
    const written = await takeScreenshots();
    for (const line of written) console.log(line);
    console.log(`${written.length} screenshots, ${SCREEN.width}×${SCREEN.height}.`);
    return 0;
  } catch (error) {
    console.error(error instanceof StoreScreenshotError ? error.message : error);
    return 1;
  }
}

process.exitCode = await main();
