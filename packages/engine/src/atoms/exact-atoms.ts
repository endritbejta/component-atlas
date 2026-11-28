import { hash64 } from '../hash';
import type { Candidate } from '../fingerprint/fingerprint';

/**
 * Exact atoms (plan §6.6): candidates grouped by shape hash plus coarse style
 * signature. This over-splits on purpose (a card with a sale badge is its own
 * atom); approximate clustering merges atoms later, and never needs to split
 * one, so atoms are the unit later stages and user overrides build on.
 */
export interface ExactAtom {
  /** Stable id derived from the key, so a component keeps its id across scans and pages. */
  readonly id: string;
  /** `shapeHash|styleSignature`. */
  readonly key: string;
  readonly shapeHash: string;
  readonly styleSignature: string;
  readonly landmark: boolean;
  /** Recorded members, in document order. */
  readonly members: readonly Candidate[];
  /** Members plus run tails the extractor counted but did not record. */
  readonly instanceCount: number;
}

export interface ExactAtomResult {
  /** Distinct keys among the candidates, singletons included. */
  readonly groups: number;
  /** Kept atoms: at least `minInstances` instances, or a landmark. */
  readonly atoms: readonly ExactAtom[];
}

/**
 * Deterministic whatever the input order: members are sorted by node id and
 * atoms by instance count (descending), then key.
 */
export function buildExactAtoms(candidates: readonly Candidate[], minInstances: number): ExactAtomResult {
  const byKey = new Map<string, Candidate[]>();
  for (const candidate of candidates) {
    const key = `${candidate.shapeHash}|${candidate.styleSignature}`;
    const members = byKey.get(key);
    if (members) members.push(candidate);
    else byKey.set(key, [candidate]);
  }

  const atoms: ExactAtom[] = [];
  for (const [key, members] of byKey) {
    members.sort((a, b) => a.node - b.node);
    const first = members[0];
    if (!first) continue;
    const instanceCount = members.reduce((sum, member) => sum + 1 + member.omittedRepeats, 0);
    // The role is part of the shape hash, so all members agree on being a landmark.
    if (instanceCount < minInstances && !first.landmark) continue;
    atoms.push({
      id: hash64(key),
      key,
      shapeHash: first.shapeHash,
      styleSignature: first.styleSignature,
      landmark: first.landmark,
      members,
      instanceCount,
    });
  }

  atoms.sort((a, b) => b.instanceCount - a.instanceCount || compareStrings(a.key, b.key));
  return { groups: byKey.size, atoms };
}

/** Code-unit order, not locale order: the same on every machine. */
const compareStrings = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
