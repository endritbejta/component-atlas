import type { Cluster } from './clustering';

export interface ClusterMatch {
  readonly truth: string;
  readonly predicted: string;
  readonly overlap: number;
  readonly jaccard: number;
}

export interface ClusterMatching {
  /** One-to-one pairs, best Jaccard first. */
  readonly matches: readonly ClusterMatch[];
  /** True clusters no predicted cluster matched: missed, or split too finely to match. */
  readonly unmatchedTruth: readonly string[];
  /** Predicted clusters that match no true cluster: noise, or merges of several components. */
  readonly unmatchedPredicted: readonly string[];
}

/**
 * Component-level view: pairs every true cluster with at most one predicted
 * cluster and the reverse. Greedy by Jaccard overlap, best first, keeping a
 * pair only at `minJaccard` or more; at 0.5 or more a cluster can overlap
 * only one partner that well, so greedy is then as good as optimal
 * assignment. Ties break by id, so the result never depends on input order.
 */
export function matchClusters(
  truth: readonly Cluster[],
  predicted: readonly Cluster[],
  minJaccard: number,
): ClusterMatching {
  const truthOf = new Map<number, Cluster>();
  for (const cluster of truth) for (const member of cluster.members) truthOf.set(member, cluster);

  const candidates: ClusterMatch[] = [];
  for (const p of predicted) {
    const overlaps = new Map<Cluster, number>();
    for (const member of p.members) {
      const t = truthOf.get(member);
      if (t) overlaps.set(t, (overlaps.get(t) ?? 0) + 1);
    }
    for (const [t, overlap] of overlaps) {
      const jaccard = overlap / (t.members.length + p.members.length - overlap);
      if (jaccard >= minJaccard) candidates.push({ truth: t.id, predicted: p.id, overlap, jaccard });
    }
  }
  candidates.sort(
    (a, b) => b.jaccard - a.jaccard || compare(a.truth, b.truth) || compare(a.predicted, b.predicted),
  );

  const usedTruth = new Set<string>();
  const usedPredicted = new Set<string>();
  const matches: ClusterMatch[] = [];
  for (const candidate of candidates) {
    if (usedTruth.has(candidate.truth) || usedPredicted.has(candidate.predicted)) continue;
    usedTruth.add(candidate.truth);
    usedPredicted.add(candidate.predicted);
    matches.push(candidate);
  }
  return {
    matches,
    unmatchedTruth: truth.map((c) => c.id).filter((id) => !usedTruth.has(id)),
    unmatchedPredicted: predicted.map((c) => c.id).filter((id) => !usedPredicted.has(id)),
  };
}

/** Code-unit order: the same on every machine. */
export const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
