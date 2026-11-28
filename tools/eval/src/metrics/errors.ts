import type { Cluster } from './clustering';
import { compare } from './matching';

/** One piece of a cluster as the other side sees it. `cluster` is null for items the other side leaves out. */
export interface Fragment {
  readonly cluster: string | null;
  readonly count: number;
}

/**
 * How one cluster is broken up on the other side. `misplaced` is how many of
 * its items would have to move to make it whole: its size minus its largest
 * fragment. Items the other side leaves out are each a singleton there.
 */
export interface ClusterError {
  readonly cluster: string;
  readonly size: number;
  readonly misplaced: number;
  /** Largest first; the null fragment (left out) last among equals. */
  readonly fragments: readonly Fragment[];
}

/** True components spread over several predicted clusters, or partly not predicted: the recall errors. */
export const splitErrors = (truth: readonly Cluster[], predicted: readonly Cluster[]): ClusterError[] =>
  clusterErrors(truth, predicted);

/** Predicted clusters that mix several true components, or nodes nobody labelled: the precision errors. */
export const mergeErrors = (truth: readonly Cluster[], predicted: readonly Cluster[]): ClusterError[] =>
  clusterErrors(predicted, truth);

/**
 * A predicted cluster in which nothing is labelled: the engine found a group
 * nobody calls a component (card parts, inline code, decorative wrappers).
 * Reported apart from merges of real components, which need different fixes.
 */
export const isNoise = (error: ClusterError): boolean => error.fragments.every((f) => f.cluster === null);

/** Errors of `subjects` against `others`, worst first; clusters that are whole on the other side are left out. */
function clusterErrors(subjects: readonly Cluster[], others: readonly Cluster[]): ClusterError[] {
  const otherOf = new Map<number, string>();
  for (const cluster of others) for (const member of cluster.members) otherOf.set(member, cluster.id);

  const errors: ClusterError[] = [];
  for (const subject of subjects) {
    const counts = new Map<string, number>();
    let leftOut = 0;
    for (const member of subject.members) {
      const other = otherOf.get(member);
      if (other === undefined) leftOut += 1;
      else counts.set(other, (counts.get(other) ?? 0) + 1);
    }
    const fragments: Fragment[] = [...counts]
      .map(([cluster, count]) => ({ cluster, count }))
      .sort((a, b) => b.count - a.count || compare(a.cluster, b.cluster));
    // Stable sort: the left-out fragment goes after named fragments of the same size.
    if (leftOut > 0) fragments.push({ cluster: null, count: leftOut });
    fragments.sort((a, b) => b.count - a.count);

    // Left-out items are singletons on the other side: together they keep only one item whole.
    const largest = Math.max(leftOut > 0 ? 1 : 0, ...counts.values());
    const misplaced = subject.members.length - largest;
    if (misplaced > 0)
      errors.push({ cluster: subject.id, size: subject.members.length, misplaced, fragments });
  }
  return errors.sort((a, b) => b.misplaced - a.misplaced || compare(a.cluster, b.cluster));
}
