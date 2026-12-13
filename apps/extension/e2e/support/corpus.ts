import {
  Corpus,
  DEFAULT_ARCHIVE_DIR,
  DEFAULT_VIEWPORT,
  REPO_ROOT,
  archiveFiles,
  type ArchiveMeta,
  type CorpusEntry,
} from '@component-atlas/capture';
import type { BrowserContext, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ExtensionBrowser } from './extension-browser';

/** One page of fixtures/corpus.txt, with where its recorded archive is. */
export interface CorpusPage extends CorpusEntry {
  har: string;
  /** Null until `pnpm capture --archive` has recorded it. */
  archive: ArchiveMeta | null;
}

/** The viewport the corpus was captured and archived at; responsive pages ask for other assets at others. */
export const CORPUS_VIEWPORT = DEFAULT_VIEWPORT;

export const RECORD_ARCHIVES_COMMAND = 'pnpm capture --list fixtures/corpus.txt --archive';

export class MissingArchiveError extends Error {
  override readonly name = 'MissingArchiveError';
}

/** The corpus pages, in corpus order; `only` narrows them to some slugs. */
export function corpusPages(only?: readonly string[]): CorpusPage[] {
  const corpus = Corpus.parse(fs.readFileSync(path.join(REPO_ROOT, 'fixtures/corpus.txt'), 'utf8'));
  const unknown = only?.filter((slug) => !corpus.entries.some((entry) => entry.slug === slug)) ?? [];
  if (unknown.length > 0) throw new Error(`Not in fixtures/corpus.txt: ${unknown.join(', ')}`);
  return corpus.entries
    .filter((entry) => !only || only.includes(entry.slug))
    .map((entry) => {
      const files = archiveFiles(DEFAULT_ARCHIVE_DIR, entry.slug);
      const archive =
        fs.existsSync(files.har) && fs.existsSync(files.meta) ? readArchiveMeta(files.meta) : null;
      return { ...entry, har: files.har, archive };
    });
}

/** @throws MissingArchiveError naming every page that has no archive yet, and the command that records them */
export function requireArchives(pages: readonly CorpusPage[]): void {
  const missing = pages.filter((page) => !page.archive).map((page) => page.slug);
  if (missing.length > 0) {
    throw new MissingArchiveError(
      `No archive for ${missing.join(', ')}. Record them once (needs the network): ${RECORD_ARCHIVES_COMMAND}`,
    );
  }
}

/**
 * Serves `page` from its archive in `context`: every http(s) request is
 * answered from the recording, under the page's real URL, and anything the
 * recording lacks is aborted, so nothing reaches the network. Extension
 * pages are not http(s), so the panel is unaffected. Returns the URL to open.
 */
export async function replayCorpusPage(context: BrowserContext, page: CorpusPage): Promise<string> {
  requireArchives([page]);
  await context.unrouteAll({ behavior: 'ignoreErrors' });
  await context.routeFromHAR(page.har, { url: /^https?:\/\//, notFound: 'abort' });
  // The URL that was requested, not where the page ended up: a client-side
  // replaceState (Next.js adding `?page=1`) changes the latter without a request.
  return page.url;
}

/** `load` can wait forever on a page with long-polling third parties; the capture CLI gives up the same way. */
const LOAD_TIMEOUT_MS = 15_000;
/** After `load`, a replayed page still hydrates and lays out lazily loaded parts. */
const SETTLE_MS = 1_000;

/**
 * Opens a replayed corpus page in a window that shows its whole viewport (so
 * thumbnails can be taken anywhere in it, as in Chrome as users run it) and
 * waits until it has settled enough to scan: `load` (or LOAD_TIMEOUT_MS),
 * then SETTLE_MS more.
 */
export async function openCorpusPage(
  extension: ExtensionBrowser,
  url: string,
): Promise<{ page: Page; tabId: number }> {
  const opened = await extension.openTab(url, { waitUntil: 'domcontentloaded' });
  await extension.fitWindowToViewport(opened.page);
  await settleCorpusPage(opened.page);
  return opened;
}

/** Waits for a corpus page opened at `domcontentloaded` to settle: any browser, with or without the extension. */
export async function settleCorpusPage(page: Page): Promise<void> {
  await page.waitForLoadState('load', { timeout: LOAD_TIMEOUT_MS }).catch(() => undefined);
  await page.waitForTimeout(SETTLE_MS);
}

/**
 * Which corpus pages an opt-in suite runs on, from its environment flag:
 * unset (skip), `1` (all 20) or a comma-separated list of slugs.
 */
export function corpusSelection(flag: string | undefined): CorpusPage[] {
  if (!flag) return [];
  return corpusPages(flag === '1' ? undefined : flag.split(','));
}

/**
 * Replays `corpusPage`, grants the extension the tab with a toolbar click,
 * opens the panel in its own window (so the page stays visible) and scans.
 * `beforeScan` runs once the page has settled, before the extension touches it.
 */
export async function scanCorpusPage(
  extension: ExtensionBrowser,
  corpusPage: CorpusPage,
  { beforeScan }: { beforeScan?: (page: Page) => Promise<void> } = {},
): Promise<{ page: Page; panel: Page; tabId: number }> {
  const url = await replayCorpusPage(extension.context, corpusPage);
  const { page, tabId } = await openCorpusPage(extension, url);
  await beforeScan?.(page);
  await extension.clickToolbarIcon(page);
  const panel = await extension.openPanel(tabId, { ownWindow: true });
  await panel.getByRole('button', { name: 'Scan page' }).click();
  await panel.getByTestId('component-list').waitFor({ timeout: 60_000 });
  return { page, panel, tabId };
}

/** A browser with the extension, set up to replay corpus pages: their viewport, no page service workers. */
export function launchForCorpus(): Promise<ExtensionBrowser> {
  return ExtensionBrowser.launch(undefined, { viewport: CORPUS_VIEWPORT, blockPageServiceWorkers: true });
}

function readArchiveMeta(file: string): ArchiveMeta {
  // Written by `pnpm capture --archive` next to the archive; trusted as our own output.
  return JSON.parse(fs.readFileSync(file, 'utf8')) as ArchiveMeta;
}
