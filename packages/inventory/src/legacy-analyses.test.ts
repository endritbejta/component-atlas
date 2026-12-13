import { inventoryExportSchema, pageAnalysisSchema, type PageAnalysis } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
// The same corpus page as engines 0.3.0 (the first build with a history) and 0.9.0 analysed it.
import engine030 from '../../../fixtures/legacy-analyses/engine-0.3.0.shop-books-toscrape.json';
import engine090 from '../../../fixtures/legacy-analyses/engine-0.9.0.shop-books-toscrape.json';
import { applyOverrides } from './apply-overrides';
import { buildInventoryExport, serializeInventoryJson, type ExportScan } from './export/export-json';
import { renderInventoryMarkdown } from './export/export-markdown';
import type { Inventory, LoggedOverride } from './inventory';
import { proposeHide, proposeRename } from './propose';

/**
 * Scans in the history outlive the engine that made them: the panel opens
 * them, applies today's override log to them and exports them, and a rescan
 * by a newer engine takes up overrides made on them. None of that may throw.
 */
const LEGACY: readonly PageAnalysis[] = [engine030, engine090].map((json) => pageAnalysisSchema.parse(json));

const scanOf = (analysis: PageAnalysis): ExportScan => ({
  id: 'scan-1',
  pageKey: 'https://books.toscrape.com/',
  origin: 'https://books.toscrape.com',
  scannedAt: Date.UTC(2026, 11, 1),
  engineVersion: analysis.engineVersion,
  extractorVersion: '0.1.0',
  settingsHash: '0123456789abcdef',
  stats: { elements: 1000, truncated: false, viewport: { width: 1440, height: 900 } },
});

/** A correction on every component: alternately renamed and hidden, as a tester going down the list. */
function correctEverything(inventory: Inventory): LoggedOverride[] {
  return inventory.entries.flatMap(({ component }, index) => {
    const proposal =
      index % 2 === 0
        ? proposeRename(inventory, component.id, `Corrected${index}`)
        : proposeHide(inventory, component.id);
    if (!proposal.ok) throw new Error(proposal.message);
    return [{ id: `override-${index}`, override: proposal.override }];
  });
}

describe.each(LEGACY.map((analysis) => [analysis.engineVersion, analysis] as const))(
  'a scan engine %s saved',
  (_version, analysis) => {
    it('takes every override made on it and exports a valid JSON and Markdown inventory', () => {
      const log = correctEverything(applyOverrides(analysis, []));
      const inventory = applyOverrides(analysis, log);

      expect(log.length).toBeGreaterThan(0);
      expect(inventory.outcomes.map(({ status }) => status)).toEqual(log.map(() => 'attached'));
      const exported = buildInventoryExport(inventory, scanOf(analysis));
      expect(inventoryExportSchema.parse(JSON.parse(serializeInventoryJson(exported)))).toEqual(exported);
      expect(renderInventoryMarkdown(exported)).toContain('Corrected0');
    });
  },
);

it('a newer engine’s scan of the page takes up the overrides made on an older one, or reports them unmatched', () => {
  const [older, newer] = LEGACY;
  if (!older || !newer) throw new Error('missing fixtures');
  const log = correctEverything(applyOverrides(older, []));

  const { outcomes } = applyOverrides(newer, log);

  // Every override has its outcome, none dropped: the ones that no longer fit are listed as unmatched.
  expect(outcomes.map(({ id }) => id)).toEqual(log.map(({ id }) => id));
  expect(outcomes.filter(({ status }) => status === 'attached').length).toBeGreaterThan(0);
});
