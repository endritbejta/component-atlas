import type { Browser } from '@playwright/test';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { newCaptureContext, type CaptureTarget } from './capture-page';
import { ARCHIVE_SCROLL, LOAD_TIMEOUT_MS, NAVIGATION_TIMEOUT_MS, archiveFiles } from './config';
import { CaptureError } from './errors';

/** fixtures/archives/<slug>.json: what an archive holds and when it was recorded. */
export interface ArchiveMeta {
  slug: string;
  url: string;
  finalUrl: string;
  recordedAt: string;
  viewport: CaptureTarget['viewport'];
  browser: string;
  /** Size and SHA-256 of the .har.zip, so a benchmark can tell which recording it ran on. */
  bytes: number;
  sha256: string;
}

/**
 * Records `target.url` into `<outDir>/<slug>.har.zip`: every response the
 * page loads while it settles and is scrolled to the bottom and back, bodies
 * included. Replayed with Playwright's `routeFromHAR`, the page then loads
 * offline, the same on every run, under its own URL (so the extension's
 * `activeTab` grant behaves as it does on the live site).
 */
export async function archivePage(
  browser: Browser,
  slug: string,
  target: CaptureTarget,
  outDir: string,
): Promise<ArchiveMeta> {
  const files = archiveFiles(outDir, slug);
  await fs.mkdir(outDir, { recursive: true });
  const context = await newCaptureContext(browser, target.viewport, { recordHar: files.har });
  let finalUrl: string;
  try {
    const page = await context.newPage();
    try {
      await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: NAVIGATION_TIMEOUT_MS });
    } catch (error) {
      throw new CaptureError('navigation_failed', `Could not load ${target.url}`, { cause: error });
    }
    await page.waitForLoadState('load', { timeout: LOAD_TIMEOUT_MS }).catch(() => undefined);
    // No named functions inside: tsx would wrap them in a `__name` helper the page doesn't have.
    await page.evaluate(async ({ stepMs, maxScreens }) => {
      for (let screen = 0; screen < maxScreens; screen++) {
        const before = scrollY;
        scrollBy(0, innerHeight);
        await new Promise((resolve) => setTimeout(resolve, stepMs));
        if (scrollY === before) break;
      }
      scrollTo(0, 0);
    }, ARCHIVE_SCROLL);
    await page.waitForTimeout(ARCHIVE_SCROLL.settleMs);
    finalUrl = page.url();
  } finally {
    await context.close(); // writes the archive
  }

  const archive = await fs.readFile(files.har);
  const meta: ArchiveMeta = {
    slug,
    url: target.url,
    finalUrl,
    recordedAt: new Date().toISOString(),
    viewport: target.viewport,
    browser: `chromium ${browser.version()}`,
    bytes: archive.byteLength,
    sha256: createHash('sha256').update(archive).digest('hex'),
  };
  await fs.writeFile(files.meta, `${JSON.stringify(meta, null, 2)}\n`);
  return meta;
}
