import type { ConsoleMessage, Page } from '@playwright/test';

/** One JavaScript error a page reported: an uncaught exception or rejection, or a `console.error`. */
export interface PageErrorRecord {
  kind: 'exception' | 'console';
  message: string;
  /** The stack of an exception, or the script URL a console message came from. */
  source: string;
}

/** Records a page's JavaScript errors from now on. */
export function recordPageErrors(page: Page): PageErrorRecord[] {
  const records: PageErrorRecord[] = [];
  page.on('pageerror', (error) => {
    records.push({ kind: 'exception', message: error.message, source: error.stack ?? '' });
  });
  page.on('console', (message: ConsoleMessage) => {
    if (message.type() === 'error')
      records.push({ kind: 'console', message: message.text(), source: message.location().url });
  });
  return records;
}

/**
 * The browser's own report of a request that failed. A replayed page aborts
 * every request its archive lacks, so these vary with timing and say nothing
 * about JavaScript; uncaught errors a failed request causes still count.
 */
const NETWORK_FAILURE = /^Failed to load resource\b/;

const EXTENSION_ORIGIN = 'chrome-extension://';

const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
/** Hex ids and hashes: a run of 8 or more hex digits with at least one digit in it. */
const HEX_ID = /\b(?=[0-9a-f]*\d)[0-9a-f]{8,}\b/gi;

/** An error's identity across runs: ids, counts and timestamps vary, the words do not. */
export function errorSignature({ kind, message }: PageErrorRecord): string {
  const words = message.replace(UUID, '<id>').replace(HEX_ID, '<id>').replace(/\d+/g, '#');
  return `${kind}: ${words.replace(/\s+/g, ' ').trim()}`;
}

/**
 * The errors of a run with the extension that the extension is responsible
 * for: any that names the extension's code, and any other the same page
 * never reported in a run without it. Network failures are left out.
 */
export function errorsAttributableToExtension(
  withExtension: readonly PageErrorRecord[],
  baselines: readonly (readonly PageErrorRecord[])[],
): PageErrorRecord[] {
  const known = new Set(baselines.flatMap((run) => run.map(errorSignature)));
  return withExtension.filter(
    (record) =>
      record.source.includes(EXTENSION_ORIGIN) ||
      record.message.includes(EXTENSION_ORIGIN) ||
      (!NETWORK_FAILURE.test(record.message) && !known.has(errorSignature(record))),
  );
}
