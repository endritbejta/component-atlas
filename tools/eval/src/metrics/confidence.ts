import type { ConfidenceBand } from '@component-atlas/schema';
import type { ClusterMatch } from './matching';
import { isAcceptedName, type AcceptedNames } from './names';

/** What one predicted component brings to the confidence stats. */
export interface ScoredPrediction {
  readonly id: string;
  readonly name?: string;
  readonly confidence?: ConfidenceBand;
}

/**
 * How the engine's High band holds up against the labels, as plan §6.8 and
 * §10 define it: `predicted` components scored High, how many of them
 * `matched` a labelled component, and how many of those carry an `accepted`
 * name. Plan §6.8 wants matched / predicted ≥ 0.9; §10 wants a reviewer to
 * accept ≥ 60% of High names. A High component that matches nothing is
 * noise or a merge: no reviewer accepts its name, so the strict §10 rate is
 * accepted / predicted, and accepted / matched isolates naming from detection.
 */
export interface HighConfidenceStats {
  readonly predicted: number;
  readonly matched: number;
  readonly accepted: number;
}

/** Null when no prediction carries a band: a predictor that does not score confidence is not measured. */
export function highConfidenceStats(
  predicted: readonly ScoredPrediction[],
  matches: readonly ClusterMatch[],
  accepted: ReadonlyMap<string, AcceptedNames>,
): HighConfidenceStats | null {
  if (!predicted.some((p) => p.confidence !== undefined)) return null;
  const truthOf = new Map(matches.map((match) => [match.predicted, match.truth]));
  const stats = { predicted: 0, matched: 0, accepted: 0 };
  for (const p of predicted) {
    if (p.confidence !== 'high') continue;
    stats.predicted += 1;
    const truth = truthOf.get(p.id);
    if (truth === undefined) continue;
    stats.matched += 1;
    if (isAcceptedName(p.name, accepted.get(truth))) stats.accepted += 1;
  }
  return stats;
}

/** Sums pages' stats; null when no page was measured. */
export function poolHighConfidence(
  pages: readonly (HighConfidenceStats | null)[],
): HighConfidenceStats | null {
  const measured = pages.filter((stats): stats is HighConfidenceStats => stats !== null);
  if (measured.length === 0) return null;
  return measured.reduce((sum, s) => ({
    predicted: sum.predicted + s.predicted,
    matched: sum.matched + s.matched,
    accepted: sum.accepted + s.accepted,
  }));
}
