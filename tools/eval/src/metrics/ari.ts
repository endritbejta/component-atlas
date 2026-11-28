import { clusterSizes, contingency, type AlignedClusterings } from './clustering';

const pairs = (n: number): number => (n * (n - 1)) / 2;

/**
 * Adjusted Rand Index (Hubert & Arabie 1985): pair agreement corrected for
 * chance, 1 for identical clusterings, about 0 for random ones, negative when
 * worse than chance. Unlike B-cubed it counts pairs, so large clusters
 * dominate it even more; it complements B-cubed, it does not replace it.
 *
 * When both clusterings are trivial in the same way (all singletons, or one
 * cluster), the formula is 0/0; they are then identical, so the index is 1,
 * as in scikit-learn.
 */
export function adjustedRandIndex(aligned: AlignedClusterings): number {
  const n = aligned.items.length;
  const sumCells = contingency(aligned).reduce((sum, cell) => sum + pairs(cell.count), 0);
  const sumTruth = [...clusterSizes(aligned.truth).values()].reduce((sum, size) => sum + pairs(size), 0);
  const sumPredicted = [...clusterSizes(aligned.predicted).values()].reduce(
    (sum, size) => sum + pairs(size),
    0,
  );

  const total = pairs(n);
  const expected = total === 0 ? 0 : (sumTruth * sumPredicted) / total;
  const max = (sumTruth + sumPredicted) / 2;
  const denominator = max - expected;
  return denominator === 0 ? 1 : (sumCells - expected) / denominator;
}
