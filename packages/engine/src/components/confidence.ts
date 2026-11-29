import type { ConfidenceBand } from '@component-atlas/schema';
import { CONFIDENCE_HIGH, CONFIDENCE_MEDIUM, CONFIDENCE_WEIGHTS } from '../config';

/**
 * Per-component confidence (plan §6.8):
 *
 *   0.35 cohesion + 0.20 support + 0.20 separation + 0.15 semantic + 0.10 consistency
 *
 * `semantic` (did a strong naming rule fire?) needs the naming rules, which
 * do not exist yet, so it is left out and the remaining weights re-normalise
 * (÷ 0.85) rather than counting it as 0, which would cap every score at 0.85
 * and make High unreachable. The source-evidence override (Phase 3) is left
 * out for the same reason. Both come back with their inputs.
 */
export interface ConfidenceInputs {
  /** Instance-weighted mean similarity of the member atoms to the medoid. */
  readonly cohesion: number;
  /** min(1, log₂(count + 1) / 3): 7 or more instances give 1. */
  readonly support: number;
  /** 1 − the highest similarity of the medoid to another cluster's medoid. */
  readonly separation: number;
  /** Share of instances in the most common parent context or style scope. */
  readonly consistency: number;
}

export interface Confidence {
  readonly score: number;
  readonly band: ConfidenceBand;
  readonly inputs: ConfidenceInputs;
}

const PRESENT_WEIGHTS = {
  cohesion: CONFIDENCE_WEIGHTS.cohesion,
  support: CONFIDENCE_WEIGHTS.support,
  separation: CONFIDENCE_WEIGHTS.separation,
  consistency: CONFIDENCE_WEIGHTS.consistency,
} as const satisfies Record<keyof ConfidenceInputs, number>;

const PRESENT_TOTAL = Object.values(PRESENT_WEIGHTS).reduce((sum, weight) => sum + weight, 0);

export function confidence(inputs: ConfidenceInputs): Confidence {
  let weighted = 0;
  for (const key of Object.keys(PRESENT_WEIGHTS) as (keyof ConfidenceInputs)[]) {
    weighted += PRESENT_WEIGHTS[key] * inputs[key];
  }
  const score = clamp01(weighted / PRESENT_TOTAL);
  return { score, band: confidenceBand(score), inputs };
}

export const confidenceBand = (score: number): ConfidenceBand =>
  score >= CONFIDENCE_HIGH ? 'high' : score >= CONFIDENCE_MEDIUM ? 'medium' : 'low';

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
