import type { ConfidenceBand, NameStrength } from '@component-atlas/schema';
import {
  CONFIDENCE_HIGH,
  CONFIDENCE_HIGH_MIN_SEMANTIC,
  CONFIDENCE_MEDIUM,
  CONFIDENCE_WEIGHTS,
} from '../config';
import type { NameDistinction } from '../naming/collisions';

/**
 * Per-component confidence (plan §6.8), a weighted sum of its inputs
 * (CONFIDENCE_WEIGHTS):
 *
 *   0.10 cohesion + 0.20 support + 0.20 separation + 0.15 semantic + 0.10 consistency + 0.25 standalone
 *
 * High also needs a strong name of its own (`CONFIDENCE_HIGH_MIN_SEMANTIC`).
 * The source-evidence override waits for Phase 3 and its source identities.
 */
export interface ConfidenceInputs {
  /** Instance-weighted mean similarity of the member atoms to the medoid. */
  readonly cohesion: number;
  /** min(1, log₂(count + 1) / 3): 7 or more instances give 1. */
  readonly support: number;
  /** 1 − the highest similarity of the medoid to another cluster's medoid. */
  readonly separation: number;
  /** How strong the naming rule that named it is, and whether the name is its own (`semanticScore`). */
  readonly semantic: number;
  /** Share of instances in the most common parent context or style scope. */
  readonly consistency: number;
  /** Share of instances that are not a lone piece of another component (`standalone.ts`). */
  readonly standalone: number;
}

export interface Confidence {
  readonly score: number;
  readonly band: ConfidenceBand;
  readonly inputs: ConfidenceInputs;
}

export function confidence(inputs: ConfidenceInputs): Confidence {
  let score = 0;
  for (const key of Object.keys(CONFIDENCE_WEIGHTS) as (keyof ConfidenceInputs)[]) {
    score += CONFIDENCE_WEIGHTS[key] * inputs[key];
  }
  score = clamp01(score);
  return { score, band: confidenceBand(score, inputs.semantic), inputs };
}

const STRENGTH_SCORES: Readonly<Record<NameStrength, number>> = { strong: 1, weak: 0.5, fallback: 0 };

/**
 * A name another, more trusted or more frequent component also earned is
 * evidence for that one first. Told apart by evidence (its landmark, a
 * class, what it shows) it counts half. Told apart only by a number, the
 * rules found nothing that makes it a different component, which is what a
 * fragment split off a larger one, or a piece of it, looks like.
 */
const DISTINCTION_SCORES: Readonly<Record<NameDistinction, number>> = {
  sole: 1,
  qualified: 0.5,
  ordinal: 0,
};

/**
 * A strong rule (a role, a content signature, a component class) is a
 * semantic match and a guess half one, as far as the name is the
 * component's own (see DISTINCTION_SCORES).
 */
export const semanticScore = (strength: NameStrength, distinction: NameDistinction = 'sole'): number =>
  STRENGTH_SCORES[strength] * DISTINCTION_SCORES[distinction];

/** The band of a score; a High score with a name the engine cannot stand behind is Medium. */
export function confidenceBand(score: number, semantic: number): ConfidenceBand {
  if (score >= CONFIDENCE_HIGH && semantic >= CONFIDENCE_HIGH_MIN_SEMANTIC) return 'high';
  return score >= CONFIDENCE_MEDIUM ? 'medium' : 'low';
}

/** What keeps a component out of High: a score under `CONFIDENCE_HIGH`, a name the engine cannot stand behind, or both. */
export interface HighShortfall {
  /** The High score it is under; null when its score is High enough. */
  readonly scoreUnder: number | null;
  /** Its name is a guess, the tag alone, or not its own. */
  readonly name: boolean;
}

/**
 * Why a Medium component is not High, by the same rule as `confidenceBand`,
 * for the panel to say so: a Medium score of 0.91 is no contradiction, its
 * name is. Null for High and Low, and for a band an older engine set by
 * another rule, where neither is short.
 */
export function highShortfall(score: number, semantic: number, band: ConfidenceBand): HighShortfall | null {
  if (band !== 'medium') return null;
  const shortfall: HighShortfall = {
    scoreUnder: score < CONFIDENCE_HIGH ? CONFIDENCE_HIGH : null,
    name: semantic < CONFIDENCE_HIGH_MIN_SEMANTIC,
  };
  return shortfall.scoreUnder !== null || shortfall.name ? shortfall : null;
}

export const support = (instanceCount: number): number => Math.min(1, Math.log2(instanceCount + 1) / 3);

/** What consistency looks at for one instance. */
export interface InstanceContext {
  /** Label of the logical parent. */
  readonly context: string;
  readonly scopes: readonly string[];
}

/**
 * The larger of two shares: instances under the most common parent label, and
 * instances carrying the most common style-scope id. Instances of one
 * component usually sit in the same kind of container or come from the same
 * framework component; look-alikes from all over the page do neither.
 */
export function consistency(instances: readonly InstanceContext[]): number {
  if (instances.length === 0) return 0;
  const contexts = new Map<string, number>();
  const scopes = new Map<string, number>();
  for (const { context, scopes: ids } of instances) {
    contexts.set(context, (contexts.get(context) ?? 0) + 1);
    for (const id of ids) scopes.set(id, (scopes.get(id) ?? 0) + 1);
  }
  const most = (counts: ReadonlyMap<string, number>) => Math.max(0, ...counts.values());
  return Math.max(most(contexts), most(scopes)) / instances.length;
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
