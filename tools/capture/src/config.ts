import path from 'node:path';

export const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');
/** Where `pnpm capture` writes fixtures: fixtures/pages/<slug>/. */
export const DEFAULT_OUT_DIR = path.join(REPO_ROOT, 'fixtures/pages');

export const DEFAULT_VIEWPORT = { width: 1440, height: 900 } as const;

/** `load` can hang on pages with long-polling or slow third parties; extraction then waits for quiet itself. */
export const NAVIGATION_TIMEOUT_MS = 45_000;
export const LOAD_TIMEOUT_MS = 15_000;

export const SCREENSHOT_QUALITY = 70;
/** Full-page screenshots stop here, which keeps each JPEG around 1 MB. */
export const SCREENSHOT_MAX_HEIGHT = 10_000;

export const FILES = {
  snapshot: 'snapshot.json.gz',
  screenshot: 'screenshot.jpg',
  meta: 'meta.json',
} as const;
