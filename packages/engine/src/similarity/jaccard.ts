/**
 * Jaccard similarity |A ∩ B| / (|A ∪ B| + prior) of two sets given as sorted
 * arrays of distinct strings (shingles and class tokens are stored that way),
 * in one merge walk with no intermediate sets. Two empty sets are identical: 1.
 *
 * `prior` (default 0, plain Jaccard) shrinks scores of small sets: one shared
 * path out of one is weaker evidence of the same component than ten out of ten.
 */
export function sortedJaccard(first: readonly string[], second: readonly string[], prior = 0): number {
  if (first.length === 0 && second.length === 0) return 1;
  let i = 0;
  let j = 0;
  let shared = 0;
  while (i < first.length && j < second.length) {
    const a = first[i] ?? '';
    const b = second[j] ?? '';
    if (a === b) {
      shared += 1;
      i += 1;
      j += 1;
    } else if (a < b) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return shared / (first.length + second.length - shared + prior);
}
