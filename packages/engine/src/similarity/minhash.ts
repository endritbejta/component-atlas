import { fmix32, hashString } from '../hash';

/**
 * MinHash and LSH banding (plan §6.6): blocking, so approximate clustering
 * scores only pairs of atoms likely to be similar instead of all n² of them.
 * Every hash is seeded from a constant, so the same input always yields the
 * same pairs in the same order.
 */

export interface BandingScheme {
  readonly bands: number;
  readonly rows: number;
  readonly seed: number;
}

/** One seed per permutation, derived from the scheme's seed by the golden-ratio sequence. */
function permutationSeeds({ bands, rows, seed }: BandingScheme): Uint32Array {
  const seeds = new Uint32Array(bands * rows);
  for (let i = 0; i < seeds.length; i++) seeds[i] = fmix32((seed + Math.imul(i + 1, 0x9e3779b9)) >>> 0);
  return seeds;
}

/**
 * The MinHash signature of a set: for each permutation, the smallest permuted
 * hash of its elements. Two sets agree on a permutation with probability
 * equal to their Jaccard similarity. An empty set gets all-ones, which only
 * other empty sets share.
 */
export function minHashSignature(elements: readonly string[], seeds: Uint32Array): Uint32Array {
  const signature = new Uint32Array(seeds.length).fill(0xffffffff);
  for (const element of elements) {
    const [base] = hashString(element);
    for (let i = 0; i < seeds.length; i++) {
      const permuted = fmix32((base ^ (seeds[i] ?? 0)) >>> 0);
      if (permuted < (signature[i] ?? 0)) signature[i] = permuted;
    }
  }
  return signature;
}

/**
 * Index pairs `[i, j]` (i < j) of sets that share at least one LSH bucket:
 * all `rows` values of some band agree. Sorted, without duplicates.
 *
 * A bucket of k identical sets yields k(k−1)/2 pairs; that is the point
 * (identical structure is the strongest candidate), and pages have at most a
 * few hundred atoms with the same shingles.
 */
export function lshCandidatePairs(
  sets: readonly (readonly string[])[],
  scheme: BandingScheme,
): [number, number][] {
  const seeds = permutationSeeds(scheme);
  const signatures = sets.map((set) => minHashSignature(set, seeds));
  const pairs = new Set<number>();
  const count = sets.length;

  for (let band = 0; band < scheme.bands; band++) {
    const buckets = new Map<string, number[]>();
    const start = band * scheme.rows;
    signatures.forEach((signature, index) => {
      const key = Array.from(signature.subarray(start, start + scheme.rows)).join(',');
      const bucket = buckets.get(key);
      if (bucket) bucket.push(index);
      else buckets.set(key, [index]);
    });
    for (const bucket of buckets.values()) {
      for (let a = 0; a < bucket.length; a++) {
        for (let b = a + 1; b < bucket.length; b++) {
          // Buckets fill in index order, so bucket[a] < bucket[b]; the pair packs into one safe integer.
          pairs.add((bucket[a] ?? 0) * count + (bucket[b] ?? 0));
        }
      }
    }
  }

  return [...pairs].sort((x, y) => x - y).map((packed) => [Math.floor(packed / count), packed % count]);
}
