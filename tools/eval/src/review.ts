import type { LabelledComponent, NameVerdict, PageLabels } from '@component-atlas/schema';
import type { ClusterMatching } from './metrics/matching';
import { isAcceptedName, nameKey, type AcceptedNames } from './metrics/names';
import type { PredictedCluster } from './prediction';

/**
 * The reviewer's side of plan §10's name metric: "High-confidence components
 * named as a reviewer accepts". On a page whose labels are reviewed, a High
 * component that matches a label is judged by the label's names, and one that
 * matches none by the reviewer's name verdict. Everything else, every High
 * component of a draft page included, is unreviewed: not a failure, just not
 * known yet.
 */
export interface NameReviewStats {
  /** High components. */
  readonly high: number;
  /** Reviewed, and named as the reviewer accepts. */
  readonly accepted: number;
  /** Reviewed, and not: a wrong name, or not a component at all. */
  readonly rejected: number;
  /** Not reviewed yet: on a draft page, or unmatched with no verdict that still applies. */
  readonly unreviewed: number;
  /** Of the unreviewed: unmatched High components whose verdict the engine has moved past. */
  readonly stale: number;
}

/** How a stored verdict applies to the engine's current component with the same id. */
export type VerdictResolution = 'accepted' | 'rejected' | 'stale';

/** The High components no labelled component matched: what the name verdict step lists. */
export const unmatchedHigh = (
  predicted: readonly PredictedCluster[],
  matching: ClusterMatching,
): PredictedCluster[] => {
  const unmatched = new Set(matching.unmatchedPredicted);
  return predicted.filter((cluster) => cluster.confidence === 'high' && unmatched.has(cluster.id));
};

/**
 * A verdict holds while the component is the one the reviewer saw: same id
 * and same instances. Its name may change under a new engine; the verdict then
 * still decides it if the new name is one the reviewer already judged
 * (the name they accepted, the name they rejected, or the right name they
 * gave). Any other name was never judged, so the verdict is stale.
 */
export function resolveVerdict(verdict: NameVerdict, current: PredictedCluster): VerdictResolution {
  const judged = verdict.component;
  if (!verdictApplies(verdict, current)) return 'stale';
  if (verdict.verdict === 'not-component') return 'rejected';
  const name = current.name === undefined ? null : nameKey(current.name);
  if (verdict.verdict === 'accepted') return name === nameKey(judged.name) ? 'accepted' : 'stale';
  if (verdict.name !== null && name === nameKey(verdict.name)) return 'accepted';
  return name === nameKey(judged.name) ? 'rejected' : 'stale';
}

/**
 * Whether a verdict is about the component the engine lists now: same id
 * and same instances. Whether the component is one at all is the
 * verdict's call while this holds, whatever the engine now names it;
 * only the name can go stale (see `resolveVerdict`).
 */
export const verdictApplies = (verdict: NameVerdict, current: PredictedCluster): boolean =>
  verdict.component.id === current.id && sameMembers(verdict.component.instances, current.members);

export interface PageNameReviewInput {
  /** Whether the page's labels are reviewed; on a draft page nothing is. */
  readonly reviewed: boolean;
  readonly predicted: readonly PredictedCluster[];
  readonly matching: ClusterMatching;
  readonly accepted: ReadonlyMap<string, AcceptedNames>;
  readonly verdicts: readonly NameVerdict[];
}

/** Null when no prediction carries a band, as for `highConfidenceStats`. */
export function nameReviewStats(input: PageNameReviewInput): NameReviewStats | null {
  const { predicted, matching } = input;
  if (!predicted.some((p) => p.confidence !== undefined)) return null;
  const high = predicted.filter((p) => p.confidence === 'high');
  if (!input.reviewed)
    return { high: high.length, accepted: 0, rejected: 0, unreviewed: high.length, stale: 0 };

  const truthOf = new Map(matching.matches.map((match) => [match.predicted, match.truth]));
  const verdictOf = new Map(input.verdicts.map((verdict) => [verdict.component.id, verdict]));
  const stats = { high: high.length, accepted: 0, rejected: 0, unreviewed: 0, stale: 0 };
  for (const cluster of high) {
    const truth = truthOf.get(cluster.id);
    const outcome =
      truth !== undefined
        ? isAcceptedName(cluster.name, input.accepted.get(truth))
          ? 'accepted'
          : 'rejected'
        : verdictOutcome(verdictOf.get(cluster.id), cluster);
    stats[outcome] += 1;
    if (outcome === 'stale') stats.unreviewed += 1;
  }
  return stats;
}

const verdictOutcome = (
  verdict: NameVerdict | undefined,
  cluster: PredictedCluster,
): VerdictResolution | 'unreviewed' =>
  verdict === undefined ? 'unreviewed' : resolveVerdict(verdict, cluster);

/** Sums pages' stats; null when no page was measured. */
export function poolNameReview(pages: readonly (NameReviewStats | null)[]): NameReviewStats | null {
  const measured = pages.filter((stats): stats is NameReviewStats => stats !== null);
  if (measured.length === 0) return null;
  return measured.reduce((sum, s) => ({
    high: sum.high + s.high,
    accepted: sum.accepted + s.accepted,
    rejected: sum.rejected + s.rejected,
    unreviewed: sum.unreviewed + s.unreviewed,
    stale: sum.stale + s.stale,
  }));
}

/** Whether any page carries reviewed data the eval report has to show. */
export const hasReviewedData = (
  pages: readonly { readonly status: string; readonly verdicts: readonly NameVerdict[] }[],
): boolean => pages.some((page) => page.status === 'reviewed' || page.verdicts.length > 0);

/**
 * What a review changed against its draft, component by component: the size
 * of the review's correction, reported beside its effect on the scores.
 * Components are paired by id, since the draft's ids are what the reviewer
 * started from; a rename re-derives the id, so it shows as one removed and
 * one added unless the instances say otherwise (see `renamed`).
 */
export interface LabelChanges {
  readonly added: number;
  readonly removed: number;
  /** Same instances under a new name, synonyms or category (paired by id, or by identical instances). */
  readonly renamed: number;
  /** Instances gained by components the draft already had. */
  readonly instancesAdded: number;
  /** Instances lost by components the draft had, deleted components' included. */
  readonly instancesRemoved: number;
}

export function labelChanges(draft: PageLabels, current: PageLabels): LabelChanges {
  const pairs = pairComponents(draft.components, current.components);
  const paired = new Set([...pairs.values()].map((component) => component.id));
  const changes = { added: 0, removed: 0, renamed: 0, instancesAdded: 0, instancesRemoved: 0 };
  for (const before of draft.components) {
    const after = pairs.get(before);
    if (!after) {
      changes.removed += 1;
      changes.instancesRemoved += before.instances.length;
      continue;
    }
    if (identity(before) !== identity(after)) changes.renamed += 1;
    const kept = new Set(after.instances);
    const had = new Set(before.instances);
    changes.instancesRemoved += before.instances.filter((node) => !kept.has(node)).length;
    changes.instancesAdded += after.instances.filter((node) => !had.has(node)).length;
  }
  changes.added = current.components.filter((component) => !paired.has(component.id)).length;
  return changes;
}

export const hasChanges = (changes: LabelChanges): boolean =>
  Object.values(changes).some((count) => count > 0);

/** Pairs by id first; a draft component left over pairs with a leftover current one holding exactly its instances. */
function pairComponents(
  draft: readonly LabelledComponent[],
  current: readonly LabelledComponent[],
): Map<LabelledComponent, LabelledComponent> {
  const pairs = new Map<LabelledComponent, LabelledComponent>();
  const byId = new Map(current.map((component) => [component.id, component]));
  for (const before of draft) {
    const after = byId.get(before.id);
    if (after) pairs.set(before, after);
  }
  const taken = new Set(pairs.values());
  const byInstances = new Map(
    current
      .filter((component) => !taken.has(component))
      .map((component) => [instanceKey(component), component]),
  );
  for (const before of draft) {
    if (pairs.has(before)) continue;
    const after = byInstances.get(instanceKey(before));
    if (!after) continue;
    pairs.set(before, after);
    byInstances.delete(instanceKey(before));
  }
  return pairs;
}

const identity = (c: LabelledComponent): string => JSON.stringify([c.name, c.synonyms, c.category]);
const instanceKey = (c: LabelledComponent): string => c.instances.join(',');

function sameMembers(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const sorted = [...b].sort((x, y) => x - y);
  return [...a].sort((x, y) => x - y).every((node, index) => node === sorted[index]);
}
