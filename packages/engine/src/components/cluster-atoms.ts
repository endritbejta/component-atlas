import type { ExactAtom } from '../atoms/exact-atoms';
import { averageLinkage, type SimilarityEdge } from '../clustering/average-linkage';
import { MINHASH_BANDS, MINHASH_ROWS, MINHASH_SEED, type EngineSettings } from '../config';
import {
  areSiblingLooks,
  atomSimilarity,
  declaredVariantPairs,
  profileAtom,
  type AtomProfile,
} from '../similarity/atom-similarity';
import { lshCandidatePairs } from '../similarity/minhash';
import { packPair, unpackPairs } from '../similarity/pairs';

/**
 * A cluster of exact atoms: one component (plan §6.6). Its atoms are the
 * variants-to-be; the medoid stands for the whole cluster, so its id is the
 * component's id and its key is what user overrides will be keyed by.
 */
export interface AtomCluster {
  /** The medoid atom's id. */
  readonly id: string;
  /** Member atoms, the medoid first, then in atom order. */
  readonly atoms: readonly ExactAtom[];
  readonly medoid: ExactAtom;
  readonly medoidProfile: AtomProfile;
  /** Profiles of `atoms`, in the same order: variants describe atoms by them. */
  readonly profiles: readonly AtomProfile[];
  readonly instanceCount: number;
  /** Instance-weighted mean similarity of the member atoms to the medoid; 1 for a single atom. */
  readonly cohesion: number;
  /** Ids of other clusters blocking paired with this one: the only ones it can be confused with. */
  readonly neighbours: readonly string[];
}

/**
 * Clusters every exact atom: MinHash/LSH and the declared-variant rule propose pairs, pairs scoring at
 * least the edge threshold become edges, and instance-weighted average
 * linkage merges while the average is at least the merge threshold. Every
 * atom ends up in exactly one cluster. Ordered like the atoms: by the
 * position of each cluster's first atom.
 */
export function clusterAtoms(atoms: readonly ExactAtom[], settings: EngineSettings): AtomCluster[] {
  const profiles = atoms.map(profileAtom);
  const similarity = (a: number, b: number): number => {
    const first = profiles[a];
    const second = profiles[b];
    return first && second ? atomSimilarity(first, second, settings) : 0;
  };

  const pairs = unionOfPairs(
    atoms.length,
    lshCandidatePairs(
      profiles.map((profile) => profile.shingles),
      { bands: MINHASH_BANDS, rows: MINHASH_ROWS, seed: MINHASH_SEED },
    ),
    declaredVariantPairs(profiles),
  );
  const edges: SimilarityEdge[] = [];
  for (const [a, b] of pairs) {
    const score = similarity(a, b);
    if (score >= settings.edgeThreshold) edges.push({ a, b, similarity: score });
  }

  const groups = joinSiblingLooks(
    averageLinkage(
      atoms.map((atom) => atom.instanceCount),
      edges,
      settings.mergeThreshold,
    ),
    siblingLookPairs(pairs, profiles, settings),
  );

  const clusterOf = new Int32Array(atoms.length);
  groups.forEach((group, index) => {
    for (const atom of group) clusterOf[atom] = index;
  });
  const neighbourIndices = groups.map(() => new Set<number>());
  for (const [a, b] of pairs) {
    const x = clusterOf[a] ?? 0;
    const y = clusterOf[b] ?? 0;
    if (x === y) continue;
    neighbourIndices[x]?.add(y);
    neighbourIndices[y]?.add(x);
  }

  const shaped = groups.map((group) => shapeCluster(group, atoms, profiles, similarity));
  return shaped.map((cluster, index) => ({
    ...cluster,
    neighbours: [...(neighbourIndices[index] ?? [])].sort((x, y) => x - y).map((i) => shaped[i]?.id ?? ''),
  }));
}

/**
 * Picks the medoid, the member with the highest instance-weighted similarity
 * to the rest (the plan's representative), and the cluster's cohesion. All
 * pairs inside one cluster are scored, not only the edges: clusters are small
 * (a handful of atoms), and a missing edge would understate cohesion.
 */
function shapeCluster(
  group: readonly number[],
  atoms: readonly ExactAtom[],
  profiles: readonly AtomProfile[],
  similarity: (a: number, b: number) => number,
): Omit<AtomCluster, 'neighbours'> {
  const members = group.map((index) => {
    const atom = atoms[index];
    if (!atom) throw new RangeError(`No atom ${index}`);
    return { index, atom };
  });
  const weightOf = (index: number) => atoms[index]?.instanceCount ?? 0;
  const totalWeight = members.reduce((sum, { atom }) => sum + atom.instanceCount, 0);

  const scores = members.map(({ index }) =>
    members.reduce(
      (sum, other) =>
        sum + weightOf(other.index) * (other.index === index ? 1 : similarity(index, other.index)),
      0,
    ),
  );
  // Ties keep the first member, which comes first in atom order: the one with the most instances.
  let best = 0;
  scores.forEach((score, position) => {
    if (score > (scores[best] ?? -1)) best = position;
  });
  const medoid = members[best];
  const medoidProfile = medoid ? profiles[medoid.index] : undefined;
  if (!medoid || !medoidProfile) throw new RangeError('An atom cluster is empty');

  const ordered = [medoid, ...members.filter((m) => m !== medoid)];
  return {
    id: medoid.atom.id,
    atoms: ordered.map((m) => m.atom),
    medoid: medoid.atom,
    medoidProfile,
    profiles: ordered.map((m) => profiles[m.index] ?? medoidProfile),
    instanceCount: totalWeight,
    cohesion: (scores[best] ?? totalWeight) / totalWeight,
  };
}

/**
 * The candidate pairs that are sibling looks, when declared variants merge
 * at all: they are declared variants, so a merge threshold above the
 * declared-variant floor (1 keeps exact atoms apart) keeps them apart too.
 */
function siblingLookPairs(
  pairs: readonly (readonly [number, number])[],
  profiles: readonly AtomProfile[],
  settings: EngineSettings,
): (readonly [number, number])[] {
  if (settings.declaredVariantSimilarity < settings.mergeThreshold) return [];
  return pairs.filter(([a, b]) => {
    const first = profiles[a];
    const second = profiles[b];
    return first !== undefined && second !== undefined && areSiblingLooks(first, second);
  });
}

/**
 * Average linkage keeps apart clusters whose atoms only partly meet: a
 * family of API entries spread over several sections, each look sibling to
 * another in some section but not in all of them. Sibling looks are the
 * author listing one component side by side (`areSiblingLooks`), so any
 * such pair joins its two clusters, transitively. Groups keep the order of
 * their first atom, as `averageLinkage` gives them.
 */
export function joinSiblingLooks(
  groups: readonly (readonly number[])[],
  siblingPairs: readonly (readonly [number, number])[],
): number[][] {
  const groupOf = new Map<number, number>();
  groups.forEach((group, index) => {
    for (const atom of group) groupOf.set(atom, index);
  });
  const root = groups.map((_, index) => index);
  const find = (index: number): number => {
    let at = index;
    while (root[at] !== at) at = root[at] ?? at;
    return at;
  };
  for (const [a, b] of siblingPairs) {
    const x = find(groupOf.get(a) ?? 0);
    const y = find(groupOf.get(b) ?? 0);
    if (x !== y) root[Math.max(x, y)] = Math.min(x, y);
  }
  const joined = new Map<number, number[]>();
  groups.forEach((group, index) => {
    const into = find(index);
    const atomsOf = joined.get(into);
    if (atomsOf) atomsOf.push(...group);
    else joined.set(into, [...group]);
  });
  return [...joined.entries()].sort(([x], [y]) => x - y).map(([, atomsOf]) => atomsOf.sort((p, q) => p - q));
}

function unionOfPairs(count: number, ...lists: readonly (readonly [number, number])[][]): [number, number][] {
  const packed = new Set<number>();
  for (const list of lists) for (const [a, b] of list) packed.add(packPair(a, b, count));
  return unpackPairs(packed, count);
}
