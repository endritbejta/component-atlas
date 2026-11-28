import { analyzeSnapshot } from '@component-atlas/engine';
import { pageAnalysisSchema } from '@component-atlas/schema';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PAGES_DIR, loadFixture } from './fixtures';
import { formatPageReport } from './format';

/**
 * Golden reports: the full atom list of a few corpus pages, without timings.
 * Any engine change that alters groupings shows up as a reviewable diff in
 * tools/atlas/golden/. After an intended change, run `pnpm test:unit -u` and
 * review the diff like code.
 */
const GOLDEN_PAGES = ['shop-books-toscrape', 'shop-scrapeme-woo', 'docs-svelte', 'dash-vuestic'];

describe.each(GOLDEN_PAGES)('golden report: %s', (slug) => {
  it('matches the committed report', async () => {
    const { snapshot } = await loadFixture(path.join(DEFAULT_PAGES_DIR, slug));
    const analysis = analyzeSnapshot(snapshot);
    expect(() => pageAnalysisSchema.parse(analysis)).not.toThrow();
    const report = formatPageReport(slug, snapshot, analysis, { top: Infinity, timings: false });
    await expect(report).toMatchFileSnapshot(path.join(import.meta.dirname, '../golden', `${slug}.txt`));
  });
});
