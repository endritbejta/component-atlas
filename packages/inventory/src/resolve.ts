import type { Component, ComponentRef } from '@component-atlas/schema';
import { shapesOf, type AtomIndex } from './atom-index';
import { ATOM_MATCH_MIN, CLASS_WEIGHT, FINGERPRINT_MATCH_MIN, SHAPE_WEIGHT } from './config';
import type { MatchTier } from './inventory';
import { compareStrings, jaccard } from './sets';

export interface Match {
  readonly id: string;
  readonly via: MatchTier;
  readonly score: number;
}

/** The fingerprint score of `component` for `ref`, or 0 when their roots differ. */
export function fingerprintScore(ref: ComponentRef, component: Component, atoms: AtomIndex): number {
  if (component.tag !== ref.tag || component.role !== ref.role) return 0;
  const shapes = jaccard(ref.shapes, shapesOf(atoms, component.atoms));
  if (ref.classTokens.length === 0 || component.classTokens.length === 0) return shapes;
  const classes = jaccard(ref.classTokens, component.classTokens);
  return (SHAPE_WEIGHT * shapes + CLASS_WEIGHT * classes) / (SHAPE_WEIGHT + CLASS_WEIGHT);
}

const TIER_RANK: Readonly<Record<MatchTier, number>> = { id: 0, atoms: 1, fingerprint: 2 };

const better = (a: Match, b: Match) =>
  TIER_RANK[a.via] - TIER_RANK[b.via] || b.score - a.score || compareStrings(a.id, b.id);

/**
 * Finds the component an override's ref names, in tiers:
 *
 * 1. **id**: the component with the ref's id. Always wins: on an unchanged
 *    page every ref attaches here.
 * 2. **atoms**: member-atom Jaccard ≥ ATOM_MATCH_MIN, for when clustering
 *    regrouped the atoms and the medoid moved.
 * 3. **fingerprint**: same root, fingerprint score ≥ FINGERPRINT_MATCH_MIN,
 *    for when a style change gave every atom a new id.
 *
 * The fallback tiers are one to one: `available` leaves out the components
 * other refs have already claimed, so two refs never fall back onto one
 * component. Ties go to the higher score, then the smaller id.
 */
export function resolveRef(
  ref: ComponentRef,
  candidates: readonly Component[],
  atoms: AtomIndex,
  available: (componentId: string) => boolean,
): Match | null {
  if (candidates.some(({ id }) => id === ref.id)) return { id: ref.id, via: 'id', score: 1 };

  let best: Match | null = null;
  for (const component of candidates) {
    if (!available(component.id)) continue;
    const overlap = jaccard(ref.atoms, component.atoms);
    const match: Match | null =
      overlap >= ATOM_MATCH_MIN
        ? { id: component.id, via: 'atoms', score: overlap }
        : scoreFingerprint(ref, component, atoms);
    if (match && (!best || better(match, best) < 0)) best = match;
  }
  return best;
}

function scoreFingerprint(ref: ComponentRef, component: Component, atoms: AtomIndex): Match | null {
  const score = fingerprintScore(ref, component, atoms);
  return score >= FINGERPRINT_MATCH_MIN ? { id: component.id, via: 'fingerprint', score } : null;
}

/** The weaker of two tiers: what a two-ref override reports. */
export const weakerTier = (a: MatchTier, b: MatchTier): MatchTier => (TIER_RANK[a] >= TIER_RANK[b] ? a : b);
