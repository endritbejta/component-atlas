import { DEFAULT_THRESHOLDS, type EvalThresholds } from './config';
import { adjustedRandIndex } from './metrics/ari';
import { bcubed, type BCubedScores } from './metrics/bcubed';
import { alignClusterings, type AlignedClusterings } from './metrics/clustering';
import { mergeErrors, splitErrors, type ClusterError } from './metrics/errors';
import { matchClusters, type ClusterMatching } from './metrics/matching';
import { highConfidenceStats, type HighConfidenceStats } from './metrics/confidence';
import { acceptedNameCount } from './metrics/names';
import type { PredictedCluster } from './prediction';
import type { TruthCluster } from './truth';

export interface PageEvaluation {
  readonly bcubed: BCubedScores;
  readonly ari: number;
  readonly matching: ClusterMatching;
  /** Accepted-name rate over matched components; null until the predictor names anything. */
  readonly nameRate: number | null;
  /** Matched components named acceptably: the numerator of `nameRate`, pooled for the micro rate. */
  readonly acceptedNames: number | null;
  /** The High band against the labels (plan §6.8, §10); null when the predictor scores no confidence. */
  readonly highConfidence: HighConfidenceStats | null;
  /** Every split and merge, worst first; reports show the top few. */
  readonly splits: readonly ClusterError[];
  readonly merges: readonly ClusterError[];
  readonly counts: {
    readonly truthComponents: number;
    readonly truthInstances: number;
    readonly predictedClusters: number;
    readonly predictedInstances: number;
  };
  /** Kept so corpus-level (micro) scores can pool pages. */
  readonly aligned: AlignedClusterings;
}

export function evaluatePage(
  truth: readonly TruthCluster[],
  predicted: readonly PredictedCluster[],
  thresholds: EvalThresholds = DEFAULT_THRESHOLDS,
): PageEvaluation {
  const aligned = alignClusterings(truth, predicted);
  const matching = matchClusters(truth, predicted, thresholds.matchJaccard);
  const predictedNames = new Map(
    predicted.flatMap((cluster) => (cluster.name === undefined ? [] : [[cluster.id, cluster.name] as const])),
  );
  const truthById = new Map(truth.map((t) => [t.id, t]));
  const acceptedNames = acceptedNameCount(matching.matches, truthById, predictedNames);
  return {
    bcubed: bcubed(aligned),
    ari: adjustedRandIndex(aligned),
    matching,
    nameRate: acceptedNames === null ? null : acceptedNames / matching.matches.length,
    acceptedNames,
    highConfidence: highConfidenceStats(predicted, matching.matches, truthById),
    splits: splitErrors(truth, predicted),
    merges: mergeErrors(truth, predicted),
    counts: {
      truthComponents: truth.length,
      truthInstances: truth.reduce((sum, t) => sum + t.members.length, 0),
      predictedClusters: predicted.length,
      predictedInstances: predicted.reduce((sum, p) => sum + p.members.length, 0),
    },
    aligned,
  };
}
