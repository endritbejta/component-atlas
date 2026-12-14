import { OVERRIDE_KINDS, type NameVerdict, type OverrideKind } from '@component-atlas/schema';
import type { Cluster } from './metrics/clustering';
import { compare } from './metrics/matching';
import { isAcceptedName } from './metrics/names';
import type { PredictedCluster } from './prediction';
import { resolveVerdict } from './review';
import type { TruthCluster } from './truth';

/**
 * Gate 1 (plan §11) counts the overrides a tester makes per page. This is the
 * offline estimate of that count: the fewest panel overrides that turn the
 * engine's inventory, as the panel lists it, into the labels. It uses only
 * what the panel offers (`OVERRIDE_KINDS`) with the panel's own limits:
 * - split moves whole atoms, one atom or one variant's atoms at a time, never
 *   the medoid, and gives the new component a generated name;
 * - merge joins two components and keeps the target's name;
 * - hide removes a whole component; rename names one.
 * What no override can do is reported, not counted: a labelled component the
 * engine never listed (the panel cannot add one), and instances whose atom
 * belongs elsewhere (the panel cannot move one instance).
 */

/** Why a correction is needed: what the diagnosis breaks the estimate down by. */
export const CORRECTION_REASONS = [
  /** A whole component no label covers (hide). */
  'not-a-component',
  /** Atoms no label covers inside a labelled component (split them off, hide them). */
  'unlabelled-atoms',
  /** Atoms of another labelled component inside this one (split them off). */
  'mixed-components',
  /** One labelled component listed as several (merge). */
  'split-component',
  /** A labelled component whose name no label or verdict accepts (rename). */
  'wrong-name',
] as const;

export type CorrectionReason = (typeof CORRECTION_REASONS)[number];

export interface Correction {
  readonly kind: OverrideKind;
  readonly reason: CorrectionReason;
  /** The predicted component the override acts on. */
  readonly component: string;
  /** The labelled component it serves; null for unlabelled atoms or components. */
  readonly truth: string | null;
}

export interface CorrectionEstimate {
  readonly corrections: readonly Correction[];
  readonly byKind: Readonly<Record<OverrideKind, number>>;
  /** Labelled components no listed component holds: no override adds one. */
  readonly missed: readonly string[];
  /** Instances left in the wrong component because their atom's majority lies elsewhere. */
  readonly strayInstances: number;
}

export interface CorrectionInput {
  readonly truth: readonly TruthCluster[];
  /** Every component the panel lists by default (the engine lists all it keeps). */
  readonly predicted: readonly PredictedCluster[];
  /** The reviewer's name verdicts: they accept a name, or a component the labels leave out. */
  readonly verdicts: readonly NameVerdict[];
}

/** One labelled component's pieces after every component is taken apart. */
interface Pieces {
  /** Listed components whose medoid belongs to it: they keep their names. */
  readonly kept: PredictedCluster[];
  /** The components atom groups were split off, one entry per split: the pieces carry generated names. */
  readonly splitOff: string[];
}

export function estimateCorrections(input: CorrectionInput): CorrectionEstimate {
  const truthOf = ownerOf(input.truth);
  const verdictOf = new Map(input.verdicts.map((verdict) => [verdict.component.id, verdict]));
  const pieces = new Map<string, Pieces>(input.truth.map((t) => [t.id, { kept: [], splitOff: [] }]));
  const piecesOf = (truth: string): Pieces => {
    const found = pieces.get(truth);
    // Owners come from the same truth list, so a miss is a bug here, not an input error.
    if (!found) throw new RangeError(`no pieces for labelled component ${truth}`);
    return found;
  };
  const corrections: Correction[] = [];
  let strayInstances = 0;

  for (const component of input.predicted) {
    const atoms = atomsOf(component).map((atom) => ({ atom, ...atomOwner(atom, truthOf) }));
    strayInstances += atoms.reduce((sum, { stray }) => sum + stray, 0);
    const keep = atoms[0]?.owner ?? null;

    for (const [owner, ids] of groupBy(atoms.slice(1), keep)) {
      const units = splitUnits(ids, component.structure?.variants ?? []);
      const reason = owner === null ? 'unlabelled-atoms' : 'mixed-components';
      for (let unit = 0; unit < units; unit += 1) {
        corrections.push({ kind: 'split', reason, component: component.id, truth: owner });
        // A split-off unlabelled group is hidden; merging the groups first saves nothing (n − 1 merges, 1 hide).
        if (owner === null) corrections.push({ kind: 'hide', reason, component: component.id, truth: null });
        else piecesOf(owner).splitOff.push(component.id);
      }
    }

    if (keep !== null) piecesOf(keep).kept.push(component);
    else corrections.push(...unlabelledCorrections(component, verdictOf.get(component.id)));
  }

  const missed: string[] = [];
  for (const truth of input.truth) {
    const fixes = pieceCorrections(truth, piecesOf(truth.id), verdictOf);
    if (fixes === null) missed.push(truth.id);
    else corrections.push(...fixes);
  }

  return { corrections, byKind: countByKind(corrections), missed, strayInstances };
}

/**
 * What one labelled component's pieces need: a merge per piece beyond the
 * first, then a rename unless the merge target's name is accepted. The
 * target is a piece whose name is accepted when there is one, since a merge
 * keeps the target's name; split-off pieces' generated names never are.
 * Null when it has no piece at all: missed, which no override fixes.
 */
function pieceCorrections(
  truth: TruthCluster,
  { kept, splitOff }: Pieces,
  verdictOf: ReadonlyMap<string, NameVerdict>,
): Correction[] | null {
  const target =
    kept.find((component) => nameAccepted(component, truth, verdictOf.get(component.id))) ?? kept[0];
  const acted = target?.id ?? splitOff[0];
  if (acted === undefined) return null;
  const of = (kind: OverrideKind, reason: CorrectionReason): Correction => ({
    kind,
    reason,
    component: acted,
    truth: truth.id,
  });
  const fixes = Array.from({ length: kept.length + splitOff.length - 1 }, () =>
    of('merge', 'split-component'),
  );
  if (!target || !nameAccepted(target, truth, verdictOf.get(target.id)))
    fixes.push(of('rename', 'wrong-name'));
  return fixes;
}

/**
 * What a listed component no label covers needs. A verdict that still
 * applies speaks for it: accepted as a component (nothing to do), renamed
 * (a rename), or not one (a hide). Without one, the labels say it is not a
 * component.
 */
function unlabelledCorrections(component: PredictedCluster, verdict: NameVerdict | undefined): Correction[] {
  const resolution = verdict === undefined ? 'stale' : resolveVerdict(verdict, component);
  const of = (kind: OverrideKind, reason: CorrectionReason): Correction[] => [
    { kind, reason, component: component.id, truth: null },
  ];
  if (resolution === 'accepted') return [];
  if (resolution === 'rejected' && verdict?.verdict === 'renamed') return of('rename', 'wrong-name');
  return of('hide', 'not-a-component');
}

function nameAccepted(
  component: PredictedCluster,
  truth: TruthCluster,
  verdict: NameVerdict | undefined,
): boolean {
  return (
    isAcceptedName(component.name, truth) ||
    (verdict !== undefined && resolveVerdict(verdict, component) === 'accepted')
  );
}

function ownerOf(truth: readonly TruthCluster[]): Map<number, string> {
  const owner = new Map<number, string>();
  for (const cluster of truth) for (const member of cluster.members) owner.set(member, cluster.id);
  return owner;
}

/** A component's atoms, the medoid first; a predictor without atoms gives one atom, which no split divides. */
const atomsOf = (component: PredictedCluster): readonly Cluster[] =>
  component.structure?.atoms ?? [{ id: component.id, members: component.members }];

/**
 * The labelled component most of an atom's instances belong to (null when
 * most are unlabelled), and how many instances that leaves misplaced. Ties go
 * to the first labelled owner by id, so the result never depends on order.
 */
function atomOwner(
  atom: Cluster,
  truthOf: ReadonlyMap<number, string>,
): { readonly owner: string | null; readonly stray: number } {
  const counts = new Map<string | null, number>();
  for (const member of atom.members) {
    const owner = truthOf.get(member) ?? null;
    counts.set(owner, (counts.get(owner) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [owner, count] of counts) {
    const better =
      count > bestCount ||
      (count === bestCount && owner !== null && (best === null || compare(owner, best) < 0));
    if (better) [best, bestCount] = [owner, count];
  }
  return { owner: best, stray: atom.members.length - bestCount };
}

/** The non-medoid atoms whose owner differs from the medoid's, grouped by owner: each group leaves. */
function groupBy(
  atoms: readonly { readonly atom: Cluster; readonly owner: string | null }[],
  keep: string | null,
): Map<string | null, Set<string>> {
  const groups = new Map<string | null, Set<string>>();
  for (const { atom, owner } of atoms) {
    if (owner === keep) continue;
    const group = groups.get(owner) ?? new Set<string>();
    group.add(atom.id);
    groups.set(owner, group);
  }
  return groups;
}

/**
 * How many splits take `leaving` off: a variant whose atoms all leave goes
 * in one split, every other atom in its own. Largest variants first; a
 * greedy cover, exact here because variants never share an atom.
 */
export function splitUnits(leaving: ReadonlySet<string>, variants: readonly (readonly string[])[]): number {
  const left = new Set(leaving);
  let units = 0;
  const whole = variants
    .filter((atoms) => atoms.length > 1 && atoms.every((atom) => leaving.has(atom)))
    .sort((a, b) => b.length - a.length);
  for (const atoms of whole) {
    units += 1;
    for (const atom of atoms) left.delete(atom);
  }
  return units + left.size;
}

function countByKind(corrections: readonly Correction[]): Record<OverrideKind, number> {
  const counts = Object.fromEntries(OVERRIDE_KINDS.map((kind) => [kind, 0])) as Record<OverrideKind, number>;
  for (const correction of corrections) counts[correction.kind] += 1;
  return counts;
}

/** The estimate's total: every override counted once. */
export const correctionCount = (estimate: CorrectionEstimate): number => estimate.corrections.length;
