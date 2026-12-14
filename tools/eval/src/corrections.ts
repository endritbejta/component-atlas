import { OVERRIDE_KINDS, type NameVerdict, type OverrideKind } from '@component-atlas/schema';
import type { Cluster } from './metrics/clustering';
import { compare } from './metrics/matching';
import { isAcceptedName } from './metrics/names';
import type { PredictedCluster } from './prediction';
import { resolveVerdict, verdictApplies } from './review';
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
 * belongs elsewhere (the panel cannot move one instance). Neither is a
 * one-instance component the labels leave out with no verdict on it: the
 * convention makes single instances optional, so nothing says whether it
 * is one.
 */

/**
 * How the estimate reads the labels, the verdicts and the panel. Each rule
 * is one written source (README, "Aligned with the written convention").
 */
export interface CorrectionRules {
  /**
   * An accepted or renamed verdict that applies (`verdictApplies`) means a
   * real component, whatever the engine names it now: a rename at most,
   * never a hide (docs/ai-review-pass.md, "Then names"). Off, a verdict
   * whose name went stale stops applying altogether.
   */
  readonly verdictJudgesComponent: boolean;
  /**
   * A one-instance unlabelled component (or split-off group) with no
   * verdict that applies is unjudged, not a hide (docs/labelling.md,
   * "Single instances are welcome but optional").
   */
  readonly singleInstancesOptional: boolean;
  /**
   * Only the panel's main list needs hides: a component `listSection`
   * collapses is out of it. A real component there needs a rename to come
   * out, even when its name is accepted.
   */
  readonly defaultView: boolean;
}

/**
 * The rule sets reports compare: task 26's reading, the convention with
 * every component listed, and the convention on the panel's default view
 * (what the corrections table reports).
 */
export const CORRECTION_RULES = {
  'task-26': { verdictJudgesComponent: false, singleInstancesOptional: false, defaultView: false },
  convention: { verdictJudgesComponent: true, singleInstancesOptional: true, defaultView: false },
  'default-view': { verdictJudgesComponent: true, singleInstancesOptional: true, defaultView: true },
} as const satisfies Record<string, CorrectionRules>;

export type CorrectionRuleSet = keyof typeof CORRECTION_RULES;
/** Every rule set, in the order reports print them: `CORRECTION_RULES`' own. */
export const CORRECTION_RULE_SETS = Object.keys(CORRECTION_RULES) as readonly CorrectionRuleSet[];
/** The rule set the corrections table and the per-page `fixes` column report. */
export const REPORTED_RULES: CorrectionRuleSet = 'default-view';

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
  /** A real component the default view collapses, named acceptably: a rename brings it into the main list. */
  'collapsed-component',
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
  /**
   * One-instance unlabelled components (or groups split off one) that no
   * verdict judges: optional by the convention, so neither counted nor
   * known to be right. One entry per such component, by the id it is listed or split off under.
   */
  readonly unjudged: readonly string[];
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

export function estimateCorrections(
  input: CorrectionInput,
  rules: CorrectionRules = CORRECTION_RULES[REPORTED_RULES],
): CorrectionEstimate {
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
  const unjudged: string[] = [];
  let strayInstances = 0;

  for (const component of input.predicted) {
    const atoms = atomsOf(component).map((atom) => ({ atom, ...atomOwner(atom, truthOf) }));
    strayInstances += atoms.reduce((sum, { stray }) => sum + stray, 0);
    const keep = atoms[0]?.owner ?? null;

    const sizeOf = new Map(atoms.map(({ atom }) => [atom.id, atom.members.length]));
    for (const [owner, ids] of groupBy(atoms.slice(1), keep)) {
      const reason = owner === null ? 'unlabelled-atoms' : 'mixed-components';
      for (const unit of splitUnits(ids, component.structure?.variants ?? [])) {
        corrections.push({ kind: 'split', reason, component: component.id, truth: owner });
        if (owner !== null) piecesOf(owner).splitOff.push(component.id);
        // A split-off unlabelled group is hidden (merging the groups first saves nothing: n − 1 merges,
        // 1 hide), unless it is a single instance the convention leaves optional.
        else if (isOptionalSingle(instancesIn(unit, sizeOf), rules)) unjudged.push(component.id);
        else corrections.push({ kind: 'hide', reason, component: component.id, truth: null });
      }
    }

    if (keep !== null) piecesOf(keep).kept.push(component);
    else {
      const fixes = unlabelledCorrections(component, verdictOf.get(component.id), rules);
      if (fixes === 'unjudged') unjudged.push(component.id);
      else corrections.push(...fixes);
    }
  }

  const missed: string[] = [];
  for (const truth of input.truth) {
    const fixes = pieceCorrections(truth, piecesOf(truth.id), verdictOf, rules);
    if (fixes === null) missed.push(truth.id);
    else corrections.push(...fixes);
  }

  return { corrections, byKind: countByKind(corrections), missed, strayInstances, unjudged };
}

/** The estimate under every rule set, for reports that compare them. */
export function estimateUnderEveryRuleSet(
  input: CorrectionInput,
): Record<CorrectionRuleSet, CorrectionEstimate> {
  return Object.fromEntries(
    CORRECTION_RULE_SETS.map((name) => [name, estimateCorrections(input, CORRECTION_RULES[name])]),
  ) as Record<CorrectionRuleSet, CorrectionEstimate>;
}

/**
 * What one labelled component's pieces need: a merge per piece beyond the
 * first, then a rename unless the merge target's name is accepted. The
 * target is a piece whose name is accepted when there is one, since a merge
 * keeps the target's name, and one in the main list before one the default
 * view collapses; split-off pieces' generated names never are accepted.
 * A collapsed target nothing is merged into needs the rename to come out
 * (see `listSection`: an edit moves it to the main list).
 * Null when it has no piece at all: missed, which no override fixes.
 */
function pieceCorrections(
  truth: TruthCluster,
  { kept, splitOff }: Pieces,
  verdictOf: ReadonlyMap<string, NameVerdict>,
  rules: CorrectionRules,
): Correction[] | null {
  const accepted = (component: PredictedCluster) =>
    nameAccepted(component, truth, verdictOf.get(component.id));
  const listed = (component: PredictedCluster) => isListed(component, rules);
  const target =
    kept.find((component) => accepted(component) && listed(component)) ??
    kept.find(accepted) ??
    kept.find(listed) ??
    kept[0];
  const acted = target?.id ?? splitOff[0];
  if (acted === undefined) return null;
  const of = (kind: OverrideKind, reason: CorrectionReason): Correction => ({
    kind,
    reason,
    component: acted,
    truth: truth.id,
  });
  const merges = kept.length + splitOff.length - 1;
  const fixes = Array.from({ length: merges }, () => of('merge', 'split-component'));
  if (!target || !accepted(target)) fixes.push(of('rename', 'wrong-name'));
  else if (!listed(target) && merges === 0) fixes.push(of('rename', 'collapsed-component'));
  return fixes;
}

/**
 * What a listed component no label covers needs. A verdict that applies
 * says whether it is real. A real component needs a rename at most: none
 * when its name is the one the reviewer accepted or gave and it is in the
 * main list. Anything else the default view collapses needs nothing, since
 * the main list never shows it. In the main list, a component the verdict
 * rejects is a hide; without a verdict, a single instance is unjudged, and
 * a repeated one is a hide, because the labels cover every unit that
 * repeats.
 */
function unlabelledCorrections(
  component: PredictedCluster,
  verdict: NameVerdict | undefined,
  rules: CorrectionRules,
): Correction[] | 'unjudged' {
  const of = (kind: OverrideKind, reason: CorrectionReason): Correction[] => [
    { kind, reason, component: component.id, truth: null },
  ];
  const listed = isListed(component, rules);
  const judged = verdict === undefined ? null : verdictJudgement(verdict, component, rules);
  if (judged?.real) {
    if (!judged.nameAccepted) return of('rename', 'wrong-name');
    return listed ? [] : of('rename', 'collapsed-component');
  }
  if (!listed) return [];
  if (judged === null && isOptionalSingle(component.members.length, rules)) return 'unjudged';
  return of('hide', 'not-a-component');
}

/**
 * What a verdict says of the component, or null when it says nothing (it
 * does not apply). Task 26's rules let a verdict lapse as soon as its name
 * went stale; under the convention's, it holds while the component is the
 * one judged, and only the name's acceptance depends on the current name.
 */
function verdictJudgement(
  verdict: NameVerdict,
  component: PredictedCluster,
  rules: CorrectionRules,
): { readonly real: boolean; readonly nameAccepted: boolean } | null {
  const resolution = resolveVerdict(verdict, component);
  const applies = rules.verdictJudgesComponent ? verdictApplies(verdict, component) : resolution !== 'stale';
  if (!applies) return null;
  return { real: verdict.verdict !== 'not-component', nameAccepted: resolution === 'accepted' };
}

/** Whether the panel shows the component in its main list under these rules. */
const isListed = (component: PredictedCluster, rules: CorrectionRules): boolean =>
  !rules.defaultView || component.section !== 'unnamed';

/** A one-instance unlabelled unit the convention leaves optional (when the rules follow it). */
const isOptionalSingle = (instances: number, rules: CorrectionRules): boolean =>
  rules.singleInstancesOptional && instances === 1;

const instancesIn = (atoms: readonly string[], sizeOf: ReadonlyMap<string, number>): number =>
  atoms.reduce((sum, atom) => sum + (sizeOf.get(atom) ?? 0), 0);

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
 * The splits that take `leaving` off, each as the atoms it moves: a variant
 * whose atoms all leave goes in one split, every other atom in its own.
 * Largest variants first; a greedy cover, exact here because variants never
 * share an atom.
 */
export function splitUnits(
  leaving: ReadonlySet<string>,
  variants: readonly (readonly string[])[],
): (readonly string[])[] {
  const left = new Set(leaving);
  const units: (readonly string[])[] = [];
  const whole = variants
    .filter((atoms) => atoms.length > 1 && atoms.every((atom) => leaving.has(atom)))
    .sort((a, b) => b.length - a.length);
  for (const atoms of whole) {
    units.push(atoms);
    for (const atom of atoms) left.delete(atom);
  }
  return [...units, ...[...left].map((atom) => [atom])];
}

function countByKind(corrections: readonly Correction[]): Record<OverrideKind, number> {
  const counts = Object.fromEntries(OVERRIDE_KINDS.map((kind) => [kind, 0])) as Record<OverrideKind, number>;
  for (const correction of corrections) counts[correction.kind] += 1;
  return counts;
}

/** The estimate's total: every override counted once. */
export const correctionCount = (estimate: CorrectionEstimate): number => estimate.corrections.length;
