import { clusterSizes, contingency, type AlignedClusterings } from './clustering';

export interface BCubedScores {
  readonly precision: number;
  readonly recall: number;
  readonly f1: number;
  /** Items scored: the union of both sides' members. */
  readonly items: number;
}

/**
 * B-cubed over items (Bagga & Baldwin; Amigó et al. 2009). For each item,
 * precision is the share of its predicted cluster that shares its true
 * cluster, recall the share of its true cluster inside its predicted one; both
 * are averaged over items, so a component with 50 instances weighs 50 times a
 * singleton. Summed per contingency cell: an item in cell (t, p) scores
 * n(t,p)/|p| and n(t,p)/|t|, and the cell holds n(t,p) such items.
 *
 * With no items at all there is nothing to get wrong, so every score is 1.
 */
export function bcubed(aligned: AlignedClusterings): BCubedScores {
  const items = aligned.items.length;
  if (items === 0) return { precision: 1, recall: 1, f1: 1, items };

  const truthSizes = clusterSizes(aligned.truth);
  const predictedSizes = clusterSizes(aligned.predicted);
  let precisionSum = 0;
  let recallSum = 0;
  for (const { truth, predicted, count } of contingency(aligned)) {
    precisionSum += (count * count) / (predictedSizes.get(predicted) ?? count);
    recallSum += (count * count) / (truthSizes.get(truth) ?? count);
  }
  const precision = precisionSum / items;
  const recall = recallSum / items;
  return { precision, recall, f1: harmonicMean(precision, recall), items };
}

export const harmonicMean = (a: number, b: number): number => (a + b === 0 ? 0 : (2 * a * b) / (a + b));
