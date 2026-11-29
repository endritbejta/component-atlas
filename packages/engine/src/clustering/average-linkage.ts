import { Heap } from './heap';

/** A similarity between items `a` and `b`; pairs without an edge count as 0. */
export interface SimilarityEdge {
  readonly a: number;
  readonly b: number;
  readonly similarity: number;
}

interface MergeCandidate {
  readonly average: number;
  /** The two clusters, by their smallest item: `low < high`. */
  readonly low: number;
  readonly high: number;
  /** Cluster versions when the entry was pushed; a merge since makes the entry stale. */
  readonly lowVersion: number;
  readonly highVersion: number;
}

/** Highest average first; ties by cluster ids, so the merge order never depends on heap internals. */
const before = (x: MergeCandidate, y: MergeCandidate): boolean =>
  x.average !== y.average ? x.average > y.average : x.low !== y.low ? x.low < y.low : x.high < y.high;

/**
 * Weighted average-linkage agglomerative clustering over a sparse similarity
 * graph (plan §6.6). Items `0..weights.length-1`; the linkage between two
 * clusters is the weight-averaged similarity over all their item pairs, with
 * missing edges as 0, so a cluster joins another only when it resembles it as
 * a whole: no chaining through one similar member (A ≈ B, B ≈ C, A ≠ C).
 * Merges the most similar pair while that average is at least `mergeThreshold`.
 * Weights must be positive (instance counts).
 *
 * Returns clusters as ascending item lists, ordered by their smallest item;
 * every item is in exactly one. Deterministic for a given input.
 */
export function averageLinkage(
  weights: readonly number[],
  edges: readonly SimilarityEdge[],
  mergeThreshold: number,
): number[][] {
  const count = weights.length;
  if (weights.some((w) => !(w > 0))) throw new RangeError('Item weights must be positive');
  const members: number[][] = weights.map((_, item) => [item]);
  const weight = Float64Array.from(weights);
  const version = new Int32Array(count);
  const active = new Uint8Array(count).fill(1);
  /** For each cluster, its linked clusters and Σ wᵢ·wⱼ·sᵢⱼ over the item pairs between them. */
  const links: Map<number, number>[] = weights.map(() => new Map<number, number>());

  for (const { a, b, similarity } of edges) {
    if (a === b || similarity <= 0) continue;
    if (a < 0 || b < 0 || a >= count || b >= count) throw new RangeError(`Edge ${a}–${b} is out of range`);
    // A repeated pair overwrites rather than adds: an edge is a similarity, not evidence to accumulate.
    const sum = (weights[a] ?? 0) * (weights[b] ?? 0) * similarity;
    links[a]?.set(b, sum);
    links[b]?.set(a, sum);
  }

  const heap = new Heap<MergeCandidate>(before);
  const pushPair = (x: number, y: number, sum: number) => {
    const [low, high] = x < y ? [x, y] : [y, x];
    heap.push({
      average: sum / ((weight[low] ?? 1) * (weight[high] ?? 1)),
      low,
      high,
      lowVersion: version[low] ?? 0,
      highVersion: version[high] ?? 0,
    });
  };
  links.forEach((linked, x) => {
    for (const [y, sum] of linked) if (x < y) pushPair(x, y, sum);
  });

  for (let next = heap.pop(); next; next = heap.pop()) {
    const { low, high } = next;
    const stale =
      !active[low] || !active[high] || version[low] !== next.lowVersion || version[high] !== next.highVersion;
    if (stale) continue;
    // Valid entries are current, and the heap pops the highest first: nothing left can reach the threshold.
    if (next.average < mergeThreshold) break;
    merge(low, high);
  }

  /** Folds `high` into `low`; the merged cluster keeps the smaller id. */
  function merge(low: number, high: number): void {
    const into = links[low] ?? new Map<number, number>();
    const from = links[high] ?? new Map<number, number>();
    into.delete(high);
    for (const [other, sum] of from) {
      if (other === low) continue;
      const combined = (into.get(other) ?? 0) + sum;
      into.set(other, combined);
      const back = links[other];
      back?.delete(high);
      back?.set(low, combined);
    }
    from.clear();
    members[low]?.push(...(members[high] ?? []));
    members[high] = [];
    weight[low] = (weight[low] ?? 0) + (weight[high] ?? 0);
    active[high] = 0;
    version[low] = (version[low] ?? 0) + 1;
    for (const [other, sum] of into) pushPair(low, other, sum);
  }

  return members
    .filter((_, cluster) => active[cluster])
    .map((items) => items.sort((x, y) => x - y))
    .sort((x, y) => (x[0] ?? 0) - (y[0] ?? 0));
}
