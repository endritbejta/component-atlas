import type { ExactAtom } from '../atoms/exact-atoms';
import { PATH_JACCARD_PRIOR, type EngineSettings } from '../config';
import { sortedJaccard } from './jaccard';
import { parseStyleSignature, styleSimilarity, type StyleProfile } from './style-similarity';

/**
 * What approximate similarity sees of an exact atom (plan §6.5). Members of
 * an atom share their shape hash and style signature, but shingles reach one
 * level deeper and classes vary, so the atom is represented by its most
 * common shingle set and by the class tokens every member carries.
 */
export interface AtomProfile {
  readonly tag: string;
  readonly role: string | null;
  /** The modal shingle set, root included: what blocking hashes, so only atoms with the same root collide. */
  readonly shingles: readonly string[];
  /**
   * The same set without the root shingle, which matching roots share by
   * construction: counting it would give two childless links a structural
   * similarity of 1 and let them merge on style alone. Empty for a leaf.
   */
  readonly paths: readonly string[];
  readonly style: StyleProfile;
  readonly classTokens: readonly string[];
}

export function profileAtom(atom: ExactAtom): AtomProfile {
  const [first] = atom.members;
  if (!first) throw new RangeError(`Atom ${atom.id} has no members`);
  const shingles = modalShingles(atom);
  return {
    tag: first.tag,
    role: first.role,
    shingles,
    paths: shingles.filter((shingle) => shingle.includes('>')),
    style: parseStyleSignature(atom.styleSignature),
    classTokens: sharedValues(atom.members.map((member) => member.classes.tokens)),
  };
}

/** The shingle set most members have; the first in document order on a tie, so the choice is deterministic. */
function modalShingles(atom: ExactAtom): readonly string[] {
  const counts = new Map<string, { shingles: readonly string[]; count: number }>();
  let best: { shingles: readonly string[]; count: number } | undefined;
  for (const member of atom.members) {
    const key = member.shingles.join('\n');
    const entry = counts.get(key) ?? { shingles: member.shingles, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
    if (!best || entry.count > best.count) best = entry;
  }
  return best?.shingles ?? [];
}

/** Values present in every list, in the first list's (sorted) order. */
export function sharedValues(lists: readonly (readonly string[])[]): string[] {
  const [first = [], ...rest] = lists;
  const sets = rest.map((values) => new Set(values));
  return first.filter((value) => sets.every((set) => set.has(value)));
}

export type SimilarityWeights = Pick<EngineSettings, 'structureWeight' | 'styleWeight' | 'classWeight'>;

/**
 * Two distinct atoms never score a full 1: they differ in shape hash or style
 * signature even where every signal here agrees (layout and run lengths are in
 * the shape hash, not in shingles). So a merge threshold of 1 means exact
 * atoms only, by the measure itself rather than by a special case.
 */
export const MAX_DISTINCT_SIMILARITY = 1 - 1e-9;

/**
 * Weighted mean of path-shingle Jaccard, style similarity and class-token
 * Jaccard, in [0, 1]. A signal one side lacks (a leaf has no paths below its
 * root, an unstyled atom no style, an atom without class tokens no tokens) is
 * left out and the weights re-normalise, as the plan asks. Roots of different
 * tags or roles never match: a button is not a card.
 */
export function atomSimilarity(a: AtomProfile, b: AtomProfile, weights: SimilarityWeights): number {
  if (a === b) return 1;
  if (a.tag !== b.tag || a.role !== b.role) return 0;
  const signals: (readonly [score: number | null, weight: number])[] = [
    [
      a.paths.length > 0 || b.paths.length > 0 ? sortedJaccard(a.paths, b.paths, PATH_JACCARD_PRIOR) : null,
      weights.structureWeight,
    ],
    [styleSimilarity(a.style, b.style), weights.styleWeight],
    [
      a.classTokens.length > 0 && b.classTokens.length > 0
        ? sortedJaccard(a.classTokens, b.classTokens)
        : null,
      weights.classWeight,
    ],
  ];
  let total = 0;
  let weightSum = 0;
  for (const [score, weight] of signals) {
    if (score === null || weight === 0) continue;
    total += score * weight;
    weightSum += weight;
  }
  return weightSum === 0 ? 0 : Math.min(MAX_DISTINCT_SIMILARITY, total / weightSum);
}
