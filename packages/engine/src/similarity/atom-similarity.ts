import type { ExactAtom } from '../atoms/exact-atoms';
import {
  DECLARED_VARIANT_MAX_ATOMS,
  OPTIONAL_PARTS_MIN_PATHS,
  PATH_JACCARD_PRIOR,
  type EngineSettings,
} from '../config';
import {
  NO_ARRANGEMENT,
  arrangementKey,
  arrangementSimilarity,
  type Arrangement,
} from '../fingerprint/arrangement';
import { isSortedSubset, sortedJaccard } from './jaccard';
import { packPair, unpackPairs } from './pairs';
import {
  differsOnlyInSkin,
  parseStyleSignature,
  styleSimilarity,
  type StyleProfile,
} from './style-similarity';

/**
 * What approximate similarity sees of an exact atom (plan §6.5). Members of
 * an atom share their shape hash and style signature, but shingles reach one
 * level deeper and classes vary, so the atom is represented by its most
 * common shingle set and by the class tokens every member carries.
 */
export interface AtomProfile {
  /** Same shape hash and a shared class token make two atoms declared variants of one component. */
  readonly shapeHash: string;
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
  /** The arrangement most members share. */
  readonly arrangement: Arrangement;
  /** The logical parents of its members, sorted and distinct: the containers it is listed in. */
  readonly parents: readonly number[];
  /** Whether most members are controls drawn as a box (`atomic.ts`): a button, or a link drawn as one. */
  readonly control: boolean;
}

export function profileAtom(atom: ExactAtom): AtomProfile {
  const [first] = atom.members;
  if (!first) throw new RangeError(`Atom ${atom.id} has no members`);
  const shingles = modalShingles(atom);
  return {
    shapeHash: atom.shapeHash,
    tag: first.tag,
    role: first.role,
    shingles,
    paths: shingles.filter((shingle) => shingle.includes('>')),
    style: parseStyleSignature(atom.styleSignature),
    classTokens: sharedValues(atom.members.map((member) => member.classes.tokens)),
    arrangement: modalArrangement(atom),
    // The root (-1) is no container: two top-level candidates are not listed side by side.
    parents: [...new Set(atom.members.map((member) => member.parent))]
      .filter((parent) => parent >= 0)
      .sort((x, y) => x - y),
    control: atom.members.filter((member) => member.atomic === 'control').length * 2 > atom.members.length,
  };
}

/** Members' rects vary (a wrapped title, a lazy image); the arrangement most share stands for the atom. */
function modalArrangement(atom: ExactAtom): Arrangement {
  const counts = new Map<string, { arrangement: Arrangement; count: number }>();
  let best: { arrangement: Arrangement; count: number } | undefined;
  for (const member of atom.members) {
    const key = arrangementKey(member.arrangement);
    const entry = counts.get(key) ?? { arrangement: member.arrangement, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
    if (!best || entry.count > best.count) best = entry;
  }
  return best?.arrangement ?? NO_ARRANGEMENT;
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

export type SimilaritySettings = Pick<
  EngineSettings,
  'structureWeight' | 'styleWeight' | 'classWeight' | 'declaredVariantSimilarity' | 'arrangementWeight'
>;

/**
 * Two distinct atoms never score a full 1: they differ in shape hash or style
 * signature even where every signal here agrees (layout and run lengths are in
 * the shape hash, not in shingles). So a merge threshold of 1 means exact
 * atoms only, by the measure itself rather than by a special case.
 */
export const MAX_DISTINCT_SIMILARITY = 1 - 1e-9;

/**
 * Weighted mean of path-shingle Jaccard, style similarity, class-token
 * Jaccard and arrangement agreement, in [0, 1]. A signal one side lacks (a
 * leaf has no paths below its root, an unstyled atom no style, an atom
 * without class tokens no tokens, a pair with no flow or image nothing to
 * arrange) is left out and the weights re-normalise, as the plan asks.
 * Roots of different tags or roles never match: a button is not a card.
 *
 * Declared variants score at least `declaredVariantSimilarity`: atoms with
 * the same shape (which fixes tag and role), the same structure laid out
 * differently (`hasSameStructure`), or one structure adding parts to the
 * other (`hasOptionalParts`), whose roots share a class token
 * (`btn` on `btn btn-primary` and `btn btn-success`) and whose styles differ
 * only in colour or opacity. A shared name is the author saying they are one
 * component, and a colour is the plan's example of a variant (§6.7). Without this, a
 * colour change outweighs everything else on small atoms, where structure
 * says little: every badge colour became its own component.
 */
export function atomSimilarity(a: AtomProfile, b: AtomProfile, settings: SimilaritySettings): number {
  if (a === b) return 1;
  const measured = measuredSimilarity(a, b, settings);
  if (settings.declaredVariantSimilarity === 0 || !areDeclaredVariants(a, b)) return measured;
  return Math.min(MAX_DISTINCT_SIMILARITY, Math.max(measured, settings.declaredVariantSimilarity));
}

const areDeclaredVariants = (a: AtomProfile, b: AtomProfile): boolean =>
  areSiblingLooks(a, b) ||
  areOneControl(a, b) ||
  ((a.shapeHash === b.shapeHash || hasSameStructure(a, b) || hasOptionalParts(a, b)) &&
    sharesValue(a.classTokens, b.classTokens) &&
    differsOnlyInSkin(a.style, b.style));

/**
 * Looks of one component listed side by side: the same root (tag and
 * role), exactly the same class names, one container, and the same
 * arrangement. Authors give the items of one list the same classes, and
 * the looks differ in what they hold: an issue card with an image instead
 * of an icon, an API entry with or without a code sample, a text button
 * beside a solid one. Structure and skin may differ freely.
 *
 * Each condition is there for a reason seen on the tuning pages (engine 0.11.0):
 * - Same classes but never siblings: 7 of 26 component groups joined
 *   different components (a navbar item and a sidebar item).
 * - Siblings with a different arrangement: 14 of the 15 atom pairs from
 *   different components (NPR's featured and standard promo cards, one
 *   class with layout modifiers). A layout a designer asks for by another
 *   name is another component (docs/labelling.md, "Variants are one
 *   component").
 * - With the arrangement too, 301 pairs were one component, 57 were in no
 *   label, and 1 joined two (a timeline card and a table card on one bare
 *   `va-card`).
 */
export function areSiblingLooks(a: AtomProfile, b: AtomProfile): boolean {
  return (
    a.tag === b.tag &&
    a.role === b.role &&
    a.classTokens.length > 0 &&
    sameValues(a.classTokens, b.classTokens) &&
    sharesValue(a.parents, b.parents) &&
    // Null: neither shows a flow or an image, so there is no layout to tell them apart.
    (arrangementSimilarity(a.arrangement, b.arrangement) ?? 1) === 1
  );
}

/** Roles a control drawn as a box is written with: what the user clicks, whichever element carries it. */
const DRAWN_CONTROL_ROLES: ReadonlySet<string | null> = new Set(['button', 'link']);

/**
 * One control written with different elements (`a.btn` and `button.btn`,
 * an `a` and a `span` with `role=button`): drawn as a box every time, with
 * exactly the same class names and only the skin apart. The element says
 * where it goes or what it does, not what the user sees; the author's
 * classes say it is one component, and a link drawn as a button is a
 * button (naming's aria rule). The tag and role gate of similarity would
 * keep them apart whatever else they share.
 */
export function areOneControl(a: AtomProfile, b: AtomProfile): boolean {
  return (
    a.control &&
    b.control &&
    DRAWN_CONTROL_ROLES.has(a.role) &&
    DRAWN_CONTROL_ROLES.has(b.role) &&
    a.classTokens.length > 0 &&
    sameValues(a.classTokens, b.classTokens) &&
    differsOnlyInSkin(a.style, b.style)
  );
}

/**
 * The same elements below the root, in a different shape hash: the shape
 * also holds layout, run lengths and text kinds, so one list item wrapping
 * to two lines, or a count in place of a word, is another shape. With the
 * author's class name on both and only the skin apart, that is one
 * component. A leaf has no structure to agree on: two childless links
 * share nothing but their tag, so leaves are left to the shape rule.
 */
function hasSameStructure(a: AtomProfile, b: AtomProfile): boolean {
  return (
    a.tag === b.tag &&
    a.role === b.role &&
    a.paths.length > 0 &&
    a.paths.length === b.paths.length &&
    a.paths.every((path, index) => path === b.paths[index])
  );
}

/**
 * One atom's structure is the other's with parts added: every path of the
 * smaller is in the larger (plan §6.10, "optional parts": a card with and
 * without its rating or colour list). Jaccard reads a card missing half its
 * parts as half similar; with the author's class name on both, it is one
 * component with an optional part.
 */
function hasOptionalParts(a: AtomProfile, b: AtomProfile): boolean {
  if (a.tag !== b.tag || a.role !== b.role) return false;
  const [part, whole] = a.paths.length <= b.paths.length ? [a, b] : [b, a];
  return part.paths.length >= OPTIONAL_PARTS_MIN_PATHS && isSortedSubset(part.paths, whole.paths);
}

/** Whether two sorted lists have a value in common. */
function sharesValue<T extends string | number>(a: readonly T[], b: readonly T[]): boolean {
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const x = a[i];
    const y = b[j];
    if (x === undefined || y === undefined) return false;
    if (x === y) return true;
    if (x < y) i++;
    else j++;
  }
  return false;
}

const sameValues = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((value, index) => value === b[index]);

/**
 * Pairs of atoms that may be declared variants, for blocking to score next
 * to its own: identical shapes can still land in different LSH buckets when
 * their deeper shingles differ, and a card missing half its parts shares too
 * few shingles to meet its full twin. Atoms meet through a (shape, token)
 * bucket, a (structure, token) bucket, a (root, token) bucket, a
 * (container, root, classes) bucket for sibling looks and a (classes)
 * bucket for controls; a bucket larger than DECLARED_VARIANT_MAX_ATOMS
 * holds a token too generic to name one component, and is skipped rather
 * than paired quadratically.
 */
export function declaredVariantPairs(profiles: readonly AtomProfile[]): [number, number][] {
  const buckets = new Map<string, number[]>();
  const add = (key: string, index: number) => {
    const bucket = buckets.get(key);
    if (bucket) bucket.push(index);
    else buckets.set(key, [index]);
  };
  profiles.forEach((profile, index) => {
    for (const token of profile.classTokens) {
      add(`shape|${profile.shapeHash}|${token}`, index);
      if (profile.paths.length > 0) add(`structure|${profile.paths.join('\n')}|${token}`, index);
      if (profile.paths.length >= OPTIONAL_PARTS_MIN_PATHS)
        add(`root|${profile.tag}|${profile.role ?? ''}|${token}`, index);
    }
    if (profile.classTokens.length > 0) {
      const classes = profile.classTokens.join(' ');
      for (const parent of profile.parents)
        add(`siblings|${parent}|${profile.tag}|${profile.role ?? ''}|${classes}`, index);
      if (profile.control) add(`control|${classes}`, index);
    }
  });
  const count = profiles.length;
  const pairs = new Set<number>();
  for (const bucket of buckets.values()) {
    if (bucket.length > DECLARED_VARIANT_MAX_ATOMS) continue;
    for (let a = 0; a < bucket.length; a++) {
      for (let b = a + 1; b < bucket.length; b++) pairs.add(packPair(bucket[a] ?? 0, bucket[b] ?? 0, count));
    }
  }
  return unpackPairs(pairs, count);
}

function measuredSimilarity(a: AtomProfile, b: AtomProfile, weights: SimilaritySettings): number {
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
    [arrangementSimilarity(a.arrangement, b.arrangement), weights.arrangementWeight],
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
