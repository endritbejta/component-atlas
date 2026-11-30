import { UNMATCHED_REASONS, inventoryExportSchema } from '@component-atlas/schema';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyOverrides } from './apply-overrides';
import { buildInventoryExport, serializeInventoryJson } from './export/export-json';
import { buildAnalysis } from './testing/analysis-builder';
import { pageShape, rescanShape, session, sessionShape, specsOf } from './testing/arbitraries';

/**
 * Properties of the override layer on random pages, random user sessions and
 * random rescans: deterministic and pure, idempotent per override, every override is accounted for, an unchanged page takes every
 * override back, the inventory keeps the analysis's invariants, and an export
 * round-trips through its schema.
 */

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const scenario = fc.record({ page: pageShape, actions: sessionShape, changes: rescanShape });

describe('override properties', () => {
  it('are deterministic and leave their inputs alone', () => {
    fc.assert(
      fc.property(scenario, ({ page, actions, changes }) => {
        const log = session(buildAnalysis(specsOf(page)), actions);
        const rescan = buildAnalysis(specsOf(page, changes));
        const [rescanBefore, logBefore] = [clone(rescan), clone(log)];
        expect(applyOverrides(rescan, log)).toEqual(applyOverrides(clone(rescan), clone(log)));
        expect(rescan).toEqual(rescanBefore);
        expect(log).toEqual(logBefore);
      }),
    );
  });

  it('are idempotent: a log delivered twice over gives what it gives once', () => {
    fc.assert(
      fc.property(scenario, ({ page, actions, changes }) => {
        const log = session(buildAnalysis(specsOf(page)), actions);
        const rescan = buildAnalysis(specsOf(page, changes));
        const once = applyOverrides(rescan, log);
        const twice = applyOverrides(rescan, [...log, ...log]);
        expect(twice.entries).toEqual(once.entries);
        expect(twice.outcomes).toEqual([...once.outcomes, ...once.outcomes]);
      }),
    );
  });

  it('account for every override: attached, or unmatched with a reason', () => {
    fc.assert(
      fc.property(scenario, ({ page, actions, changes }) => {
        const log = session(buildAnalysis(specsOf(page)), actions);
        const { outcomes } = applyOverrides(buildAnalysis(specsOf(page, changes)), log);
        expect(outcomes.map(({ id }) => id)).toEqual(log.map(({ id }) => id));
        for (const outcome of outcomes) {
          if (outcome.status === 'unmatched') expect(UNMATCHED_REASONS).toContain(outcome.reason);
          else expect(outcome.status).toBe('attached');
        }
      }),
    );
  });

  it('all re-attach, by id, to a rescan of an unchanged page', () => {
    fc.assert(
      fc.property(pageShape, sessionShape, (page, actions) => {
        const log = session(buildAnalysis(specsOf(page)), actions);
        const { outcomes } = applyOverrides(buildAnalysis(specsOf(page)), log);
        expect(outcomes.every((outcome) => outcome.status === 'attached' && outcome.via === 'id')).toBe(true);
      }),
    );
  });

  it('keep the analysis invariants: one owner per atom, unique names, figures from the atoms', () => {
    fc.assert(
      fc.property(scenario, ({ page, actions, changes }) => {
        const log = session(buildAnalysis(specsOf(page)), actions);
        const rescan = buildAnalysis(specsOf(page, changes));
        const inventory = applyOverrides(rescan, log);
        const atoms = new Map(inventory.atoms.map((atom) => [atom.id, atom]));

        const owners = inventory.entries.flatMap(({ component }) => component.atoms);
        expect(new Set(owners).size).toBe(owners.length);
        expect(owners.sort()).toEqual(rescan.components.flatMap(({ atoms: ids }) => ids).sort());

        const names = inventory.entries.map(({ component }) => component.name);
        expect(new Set(names).size).toBe(names.length);

        for (const { component } of inventory.entries) {
          const members = component.atoms.map((id) => atoms.get(id));
          expect(members.every((atom) => atom?.component === component.id)).toBe(true);
          expect(component.instances).toEqual(
            members.flatMap((atom) => atom?.instances ?? []).sort((a, b) => a - b),
          );
          expect(component.variants.flatMap((variant) => variant.atoms).sort()).toEqual(
            [...component.atoms].sort(),
          );
        }
      }),
    );
  });

  it('export documents that round-trip through their schema byte for byte', () => {
    fc.assert(
      fc.property(
        scenario,
        fc.integer({ min: 0, max: 4_102_444_800_000 }),
        ({ page, actions, changes }, scannedAt) => {
          const log = session(buildAnalysis(specsOf(page)), actions);
          const inventory = applyOverrides(buildAnalysis(specsOf(page, changes)), log);
          const json = serializeInventoryJson(
            buildInventoryExport(inventory, {
              id: 'scan',
              pageKey: 'https://example.com/',
              origin: 'https://example.com',
              scannedAt,
              engineVersion: '0.3.0',
              extractorVersion: '0.2.0',
              settingsHash: '0000000000000000',
              stats: { elements: 10, truncated: false, viewport: { width: 1280, height: 800 } },
            }),
          );
          expect(serializeInventoryJson(inventoryExportSchema.parse(JSON.parse(json)))).toBe(json);
        },
      ),
    );
  });
});
