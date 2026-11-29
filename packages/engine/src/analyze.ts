import type { PageAnalysis, Snapshot } from '@component-atlas/schema';
import { buildExactAtoms } from './atoms/exact-atoms';
import { selectCandidates } from './candidates/select';
import { clusterAtoms } from './components/cluster-atoms';
import { refineComponents } from './components/refine';
import { ENGINE_VERSION, resolveSettings, type EngineSettings } from './config';
import { fingerprintCandidates } from './fingerprint/fingerprint';
import type { PageGeometry } from './naming/subject';
import { buildLogicalTree } from './tree/logical-tree';
import { buildSnapshotTree } from './tree/snapshot-tree';

export interface AnalyzeOptions {
  /** Overrides of DEFAULT_SETTINGS; the eval harness sweeps these. */
  readonly settings?: Partial<EngineSettings>;
  /** Clock for phase timings, in ms. Defaults to `performance.now`, present in workers and Node alike. */
  readonly now?: () => number;
}

/**
 * Snapshot → components: index and collapse wrappers, select candidates,
 * fingerprint them, group exactly into atoms, cluster near-duplicate atoms,
 * then keep, fold parts, name, split into variants and score. Pure and deterministic: the same snapshot
 * and settings give the same result, timings aside.
 *
 * @throws EngineError `invalid_snapshot` or `invalid_settings`
 */
export function analyzeSnapshot(snapshot: Snapshot, options: AnalyzeOptions = {}): PageAnalysis {
  const settings = resolveSettings(options.settings);
  const now = options.now ?? (() => performance.now());
  const t0 = now();

  const logical = buildLogicalTree(buildSnapshotTree(snapshot.nodes), settings.wrapperRectTolerancePx);
  const t1 = now();
  const selection = selectCandidates(logical, settings);
  const t2 = now();
  const candidates = fingerprintCandidates(logical, selection.candidates, settings);
  const t3 = now();
  const atoms = buildExactAtoms(candidates);
  const t4 = now();
  const clusters = clusterAtoms(atoms, settings);
  const t5 = now();
  const refined = refineComponents(clusters, atoms, logical, pageGeometry(snapshot), settings);
  const t6 = now();

  return {
    engineVersion: ENGINE_VERSION,
    counts: {
      nodes: snapshot.nodes.length,
      logicalNodes: logical.nodes.length,
      candidates: candidates.length,
      groups: atoms.length,
      atoms: refined.atoms.length,
      clusters: clusters.length,
      components: refined.components.length,
      parts: refined.parts,
      frames: refined.frames,
    },
    rejected: { ...selection.rejected },
    timings: {
      tree: t1 - t0,
      candidates: t2 - t1,
      fingerprints: t3 - t2,
      atoms: t4 - t3,
      clustering: t5 - t4,
      refine: t6 - t5,
      total: t6 - t0,
    },
    components: [...refined.components],
    atoms: [...refined.atoms],
  };
}

const pageGeometry = ({ meta }: Snapshot): PageGeometry => ({
  width: meta.documentSize.width,
  height: meta.documentSize.height,
  viewportHeight: meta.viewport.height,
});
