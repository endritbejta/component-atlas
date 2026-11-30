import { analyzeSnapshot } from '@component-atlas/engine';
import {
  applyOverrides,
  buildInventoryExport,
  proposeHide,
  proposeRename,
  serializeInventoryJson,
  type LoggedOverride,
} from '@component-atlas/inventory';
import { inventoryExportSchema } from '@component-atlas/schema';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PAGES_DIR, listFixtureDirs, loadFixture } from './fixtures';

/**
 * The plan's §10 bar on real pages: overrides survive a rescan of an unchanged
 * page with 100% re-application, and every export validates. Each corpus page
 * gets a rename of every component and a hide of every third, and a fresh
 * analysis of the same snapshot takes all of them back by id.
 */
const dirs = await listFixtureDirs(DEFAULT_PAGES_DIR);

describe.each(dirs.map((dir) => path.basename(dir)))('overrides on %s', (slug) => {
  it('all re-attach to a rescan, and the export validates', async () => {
    const { snapshot } = await loadFixture(path.join(DEFAULT_PAGES_DIR, slug));
    const base = applyOverrides(analyzeSnapshot(snapshot), []);
    const log: LoggedOverride[] = base.entries.flatMap(({ component }, index) => {
      const proposals = [proposeRename(base, component.id, `Edited ${component.name}`)];
      if (index % 3 === 0) proposals.push(proposeHide(base, component.id));
      return proposals.flatMap((proposal, at) =>
        proposal.ok ? [{ id: `${component.id}-${at}`, override: proposal.override }] : [],
      );
    });
    expect(log.length).toBeGreaterThanOrEqual(base.entries.length);

    const rescan = applyOverrides(analyzeSnapshot(snapshot), log);
    expect(
      rescan.outcomes.filter((outcome) => outcome.status !== 'attached' || outcome.via !== 'id'),
    ).toEqual([]);

    const json = serializeInventoryJson(
      buildInventoryExport(rescan, {
        id: slug,
        pageKey: snapshot.meta.url,
        origin: new URL(snapshot.meta.url).origin,
        scannedAt: 0,
        engineVersion: rescan.engineVersion,
        extractorVersion: snapshot.meta.extractorVersion,
        settingsHash: '0000000000000000',
        stats: {
          elements: snapshot.nodes.length,
          truncated: snapshot.meta.truncated,
          viewport: snapshot.meta.viewport,
        },
      }),
    );
    expect(serializeInventoryJson(inventoryExportSchema.parse(JSON.parse(json)))).toBe(json);
  });
});
