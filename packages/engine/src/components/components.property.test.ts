import type { PageAnalysis } from '@component-atlas/schema';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { analyzeSnapshot } from '../analyze';
import { buildExactAtoms } from '../atoms/exact-atoms';
import { selectCandidates } from '../candidates/select';
import { resolveSettings } from '../config';
import { fingerprintCandidates } from '../fingerprint/fingerprint';
import { buildSnapshot, type ElementSpec } from '../testing/snapshot-builder';
import { buildLogicalTree } from '../tree/logical-tree';
import { buildSnapshotTree } from '../tree/snapshot-tree';
import { clusterAtoms } from './cluster-atoms';

const TAGS = ['div', 'span', 'li', 'a', 'img', 'button', 'article', 'h3', 'p', 'nav'];
const ROLES: Record<string, string | null> = {
  li: 'listitem',
  a: 'link',
  img: 'img',
  button: 'button',
  article: 'article',
  h3: 'heading',
  nav: 'navigation',
};
const BACKGROUNDS = ['rgba(0, 0, 0, 0)', 'rgb(255, 255, 255)', 'rgb(240, 240, 240)', 'rgb(0, 0, 255)'];
const RADII = ['0', '1-4', '5-12'] as const;

/** A random element tree, `levels` deep, with box styling that varies between copies. */
function treeArb(levels: number): fc.Arbitrary<ElementSpec> {
  return fc
    .record({
      tag: fc.constantFrom(...TAGS),
      text: fc.option(fc.constantFrom('a', 'bb', 'ccc'), { nil: undefined }),
      style: fc.record({
        display: fc.constantFrom('block', 'flex-row', 'inline'),
        backgroundColor: fc.constantFrom(...BACKGROUNDS),
        borderRadius: fc.constantFrom(...RADII),
      }),
      children:
        levels === 0 ? fc.constant<ElementSpec[]>([]) : fc.array(treeArb(levels - 1), { maxLength: 3 }),
    })
    .map((spec) => ({ ...spec, role: ROLES[spec.tag] ?? null }));
}

/** A page of a few templates, each repeated, so atoms, clusters and parts all occur. */
const PAGE = fc
  .array(fc.tuple(treeArb(3), fc.integer({ min: 1, max: 4 })), { minLength: 1, maxLength: 4 })
  .chain((templates) =>
    fc.shuffledSubarray(
      templates.flatMap(([template, copies]) => Array.from({ length: copies }, () => template)),
      { minLength: templates.reduce((sum, [, copies]) => sum + copies, 0) },
    ),
  )
  .map((children) => buildSnapshot({ tag: 'body', children }));

/** Settings that merge eagerly, so the properties see many multi-atom clusters. */
const LOOSE = { edgeThreshold: 0.4, mergeThreshold: 0.5 };
const SETTINGS = fc.constantFrom({}, LOOSE, { ...LOOSE, partContainment: 0.5 });

const clusterNodes = (analysis: PageAnalysis): number[] =>
  analysis.components.flatMap((c) => [...c.instances, ...c.parts.flatMap((p) => p.instances)]);

describe('component properties', () => {
  it('are deterministic: the same snapshot and settings give the same analysis', () => {
    fc.assert(
      fc.property(PAGE, SETTINGS, (snapshot, settings) => {
        const now = () => 0;
        expect(analyzeSnapshot(snapshot, { settings, now })).toEqual(
          analyzeSnapshot(snapshot, { settings, now }),
        );
      }),
    );
  });

  it('put every candidate in at most one component or part, and every atom in one', () => {
    fc.assert(
      fc.property(PAGE, SETTINGS, (snapshot, settings) => {
        const analysis = analyzeSnapshot(snapshot, { settings });
        const nodes = clusterNodes(analysis);
        expect(new Set(nodes).size).toBe(nodes.length);
        const atoms = analysis.components.flatMap((c) => [...c.atoms, ...c.parts.flatMap((p) => p.atoms)]);
        expect(new Set(atoms).size).toBe(atoms.length);
        expect(new Set(atoms)).toEqual(new Set(analysis.atoms.map((atom) => atom.id)));
      }),
    );
  });

  it('nest every part instance strictly inside an instance of its component', () => {
    fc.assert(
      fc.property(PAGE, SETTINGS, (snapshot, settings) => {
        const analysis = analyzeSnapshot(snapshot, { settings });
        for (const component of analysis.components) {
          const hosts = new Set(component.instances);
          for (const part of component.parts) {
            for (const node of part.instances) {
              let at = snapshot.nodes[node]?.parent ?? -1;
              while (at !== -1 && !hosts.has(at)) at = snapshot.nodes[at]?.parent ?? -1;
              expect(at, `part node ${node} of ${component.id}`).not.toBe(-1);
              expect(at).not.toBe(node);
            }
          }
        }
      }),
    );
  });

  it('reproduce the exact atoms at a merge threshold of 1', () => {
    fc.assert(
      fc.property(PAGE, (snapshot) => {
        const settings = resolveSettings({ mergeThreshold: 1, edgeThreshold: 0 });
        const logical = buildLogicalTree(buildSnapshotTree(snapshot.nodes), settings.wrapperRectTolerancePx);
        const ids = selectCandidates(logical, settings).candidates;
        const atoms = buildExactAtoms(fingerprintCandidates(logical, ids, settings));
        const clusters = clusterAtoms(atoms, settings);
        expect(clusters.map((cluster) => cluster.atoms.map((atom) => atom.id))).toEqual(
          atoms.map((atom) => [atom.id]),
        );
        const analysis = analyzeSnapshot(snapshot, { settings });
        for (const component of analysis.components) {
          expect(component.atoms).toEqual([component.id]);
          for (const part of component.parts) expect(part.atoms).toEqual([part.id]);
        }
      }),
    );
  });
});
