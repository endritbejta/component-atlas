import type { Atom, PageAnalysis, Snapshot } from '@component-atlas/schema';
import { buildExactAtoms, type ExactAtom } from './atoms/exact-atoms';
import { selectCandidates } from './candidates/select';
import { ENGINE_VERSION, resolveSettings, type EngineSettings } from './config';
import { fingerprintCandidates } from './fingerprint/fingerprint';
import { buildLogicalTree } from './tree/logical-tree';
import { buildSnapshotTree } from './tree/snapshot-tree';

export interface AnalyzeOptions {
  /** Overrides of DEFAULT_SETTINGS; the eval harness sweeps these. */
  readonly settings?: Partial<EngineSettings>;
  /** Clock for phase timings, in ms. Defaults to `performance.now`, present in workers and Node alike. */
  readonly now?: () => number;
}

/**
 * Snapshot → exact atoms: index and collapse wrappers, select candidates,
 * fingerprint them, group exactly. Pure and deterministic: the same snapshot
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
  const { groups, atoms } = buildExactAtoms(candidates, settings.minAtomInstances);
  const t4 = now();

  return {
    engineVersion: ENGINE_VERSION,
    counts: {
      nodes: snapshot.nodes.length,
      logicalNodes: logical.nodes.length,
      candidates: candidates.length,
      groups,
      atoms: atoms.length,
    },
    rejected: { ...selection.rejected },
    timings: { tree: t1 - t0, candidates: t2 - t1, fingerprints: t3 - t2, atoms: t4 - t3, total: t4 - t0 },
    atoms: atoms.map(toAtom),
  };
}

function toAtom(atom: ExactAtom): Atom {
  const [first, ...rest] = atom.members;
  if (!first) throw new RangeError(`Atom ${atom.id} has no members`);
  return {
    id: atom.id,
    shapeHash: atom.shapeHash,
    styleSignature: atom.styleSignature,
    descriptor: first.descriptor,
    tag: first.tag,
    role: first.role,
    landmark: atom.landmark,
    instanceCount: atom.instanceCount,
    instances: atom.members.map((member) => member.node),
    classTokens: intersect(
      first.classes.tokens,
      rest.map((m) => m.classes.tokens),
    ),
    scopeIds: intersect(
      first.classes.scopes,
      rest.map((m) => m.classes.scopes),
    ),
  };
}

/** Values of `first` present in every one of `others`; keeps `first`'s (sorted) order. */
function intersect(first: readonly string[], others: readonly (readonly string[])[]): string[] {
  const sets = others.map((values) => new Set(values));
  return first.filter((value) => sets.every((set) => set.has(value)));
}
