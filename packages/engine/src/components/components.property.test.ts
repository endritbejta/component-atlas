import type { PageAnalysis } from '@component-atlas/schema';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { analyzeSnapshot } from '../analyze';
import { buildExactAtoms } from '../atoms/exact-atoms';
import { selectCandidates } from '../candidates/select';
import { resolveSettings } from '../config';
import { fingerprintCandidates } from '../fingerprint/fingerprint';
import { PAGE, SETTINGS } from '../testing/arbitraries';
import { buildLogicalTree } from '../tree/logical-tree';
import { buildSnapshotTree } from '../tree/snapshot-tree';
import { clusterAtoms } from './cluster-atoms';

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
