/**
 * The common ground every metric works on: two clusterings of the same
 * items. Ground truth and predictions each list clusters of node ids; an item
 * one side does not mention is a singleton there. So a predicted atom of
 * decorative divs nobody labelled hurts precision, and a labelled component
 * the engine never found hurts recall, exactly as plan §13 asks.
 */

/** A group of items; `members` are node ids and must not repeat across clusters of one side. */
export interface Cluster {
  readonly id: string;
  readonly members: readonly number[];
}

/**
 * Both clusterings as dense label arrays over one item list: item `i` is in
 * truth cluster `truth[i]` and predicted cluster `predicted[i]`. Singletons
 * get fresh labels, so every label value is a real cluster.
 */
export interface AlignedClusterings {
  readonly items: readonly number[];
  readonly truth: Int32Array;
  readonly predicted: Int32Array;
}

/**
 * Items are the union of both sides' members, ascending.
 * @throws RangeError when one side lists a member in two clusters: that is a bug upstream, not a metric input.
 */
export function alignClusterings(
  truth: readonly Cluster[],
  predicted: readonly Cluster[],
): AlignedClusterings {
  const truthOf = labelsOf(truth, 'truth');
  const predictedOf = labelsOf(predicted, 'predicted');
  const items = [...new Set([...truthOf.keys(), ...predictedOf.keys()])].sort((a, b) => a - b);

  const fill = (labelOf: ReadonlyMap<number, number>, clusters: number): Int32Array => {
    let next = clusters;
    return Int32Array.from(items, (item) => labelOf.get(item) ?? next++);
  };
  return { items, truth: fill(truthOf, truth.length), predicted: fill(predictedOf, predicted.length) };
}

function labelsOf(clusters: readonly Cluster[], side: string): Map<number, number> {
  const labelOf = new Map<number, number>();
  clusters.forEach((cluster, label) => {
    for (const member of cluster.members) {
      if (labelOf.has(member)) throw new RangeError(`${side}: item ${member} is in two clusters`);
      labelOf.set(member, label);
    }
  });
  return labelOf;
}

/**
 * Several pages as one clustering, for micro averages: labels are offset per
 * page so clusters never span pages. Items keep their page-local ids.
 */
export function concatAlignments(pages: readonly AlignedClusterings[]): AlignedClusterings {
  const items: number[] = [];
  const truth: number[] = [];
  const predicted: number[] = [];
  let truthOffset = 0;
  let predictedOffset = 0;
  for (const page of pages) {
    items.push(...page.items);
    page.truth.forEach((label) => truth.push(label + truthOffset));
    page.predicted.forEach((label) => predicted.push(label + predictedOffset));
    truthOffset += maxLabel(page.truth) + 1;
    predictedOffset += maxLabel(page.predicted) + 1;
  }
  return { items, truth: Int32Array.from(truth), predicted: Int32Array.from(predicted) };
}

const maxLabel = (labels: Int32Array): number => labels.reduce((max, label) => Math.max(max, label), -1);

/** Sizes of each label's cluster, indexed by label. */
export function clusterSizes(labels: Int32Array): Map<number, number> {
  const sizes = new Map<number, number>();
  for (const label of labels) sizes.set(label, (sizes.get(label) ?? 0) + 1);
  return sizes;
}

export interface ContingencyCell {
  readonly truth: number;
  readonly predicted: number;
  /** Items in both clusters. */
  readonly count: number;
}

/** Non-empty cells of the contingency table: items per (truth, predicted) cluster pair. */
export function contingency({ truth, predicted }: AlignedClusterings): ContingencyCell[] {
  const cells = new Map<string, { truth: number; predicted: number; count: number }>();
  truth.forEach((t, i) => {
    const p = predicted[i] ?? -1;
    const key = `${t}:${p}`;
    const cell = cells.get(key);
    if (cell) cell.count += 1;
    else cells.set(key, { truth: t, predicted: p, count: 1 });
  });
  return [...cells.values()];
}
