import { snapshotSchema, type Snapshot } from '@component-atlas/schema';
import type { Browser, BrowserContext, Page } from '@playwright/test';
// Type only: brings in the `__componentAtlas` global the bundle declares, for packages importing this one.
import type {} from './browser-entry';
import { extractorBundle } from './bundle';
import { LOAD_TIMEOUT_MS, NAVIGATION_TIMEOUT_MS, SCREENSHOT_MAX_HEIGHT, SCREENSHOT_QUALITY } from './config';
import { CaptureError } from './errors';

export interface Viewport {
  width: number;
  height: number;
}

export interface CaptureTarget {
  url: string;
  viewport: Viewport;
  deep: boolean;
}

export interface CaptureResult {
  snapshot: Snapshot;
  /** JPEG of the page from the top, at most SCREENSHOT_MAX_HEIGHT tall. */
  screenshot: Buffer;
  screenshotHeight: number;
  finalUrl: string;
}

/**
 * A fresh context per capture, with everything that could vary between runs
 * pinned: viewport, pixel ratio, locale, time zone, colour scheme, motion.
 * bypassCSP lets the extractor bundle run on pages with a strict CSP.
 */
export async function newCaptureContext(
  browser: Browser,
  viewport: Viewport,
  { recordHar }: { recordHar?: string } = {},
): Promise<BrowserContext> {
  return browser.newContext({
    // Archives the page's network traffic into a zip, bodies included, for offline replay.
    ...(recordHar && {
      recordHar: { path: recordHar, content: 'attach' as const, mode: 'minimal' as const },
    }),
    viewport,
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'light',
    reducedMotion: 'reduce',
    bypassCSP: true,
    serviceWorkers: 'block', // a cached SW response would make two captures differ
  });
}

/** Defines `__componentAtlas` in the page's main world. Run again after every navigation. */
export async function injectExtractor(page: Page): Promise<void> {
  await page.evaluate(await extractorBundle());
}

/** Runs the injected extractor and validates what comes back against the snapshot schema. */
export async function extractInPage(page: Page, options: { deep: boolean }): Promise<Snapshot> {
  let raw: unknown;
  try {
    raw = await page.evaluate(async (opts) => {
      if (!globalThis.__componentAtlas) throw new Error('The extractor bundle is not injected.');
      return globalThis.__componentAtlas.extract(opts);
    }, options);
  } catch (error) {
    throw new CaptureError('extraction_failed', `Extraction failed on ${page.url()}`, { cause: error });
  }
  const parsed = snapshotSchema.safeParse(raw);
  if (!parsed.success) {
    throw new CaptureError(
      'extraction_failed',
      `Invalid snapshot from ${page.url()}: ${parsed.error.message}`,
    );
  }
  return parsed.data;
}

/** Loads `target.url`, extracts its snapshot and screenshots it. */
export async function capturePage(browser: Browser, target: CaptureTarget): Promise<CaptureResult> {
  const context = await newCaptureContext(browser, target.viewport);
  try {
    const page = await context.newPage();
    try {
      await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: NAVIGATION_TIMEOUT_MS });
    } catch (error) {
      throw new CaptureError('navigation_failed', `Could not load ${target.url}`, { cause: error });
    }
    // Best effort: the extractor's own stability wait covers pages whose `load` never fires.
    await page.waitForLoadState('load', { timeout: LOAD_TIMEOUT_MS }).catch(() => undefined);

    await injectExtractor(page);
    const snapshot = await extractInPage(page, { deep: target.deep });

    const screenshotHeight = Math.min(snapshot.meta.documentSize.height, SCREENSHOT_MAX_HEIGHT);
    const screenshot = await page.screenshot({
      type: 'jpeg',
      quality: SCREENSHOT_QUALITY,
      fullPage: true,
      clip: { x: 0, y: 0, width: target.viewport.width, height: Math.max(screenshotHeight, 1) },
    });
    return { snapshot, screenshot, screenshotHeight, finalUrl: page.url() };
  } finally {
    await context.close();
  }
}
