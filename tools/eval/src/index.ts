// Detection evaluation (plan §13): ground truth against predictions. Pure:
// no file system and no DOM, so the CLI (tools/atlas), the labelling tool
// and later a worker share one implementation. Reading and writing labels,
// the corpus manifest and the baseline is tools/atlas's job.
export {
  BASELINE_VERSION,
  baselineSchema,
  compareWithBaseline,
  parseBaseline,
  updatedBaseline,
  type Baseline,
  type BaselineComparison,
  type BaselinePage,
  type PageComparison,
} from './baseline';
export { BASELINE_PRECISION, DEFAULT_THRESHOLDS, type EvalThresholds } from './config';
export {
  GROUPS,
  evaluateCorpus,
  median,
  summarise,
  summariseGroups,
  type CorpusEvaluation,
  type EvalPageInput,
  type EvalPageResult,
  type GroupKey,
  type CorrectionSummary,
  type GroupSummary,
  type PageReviewEffect,
  type Scores,
} from './corpus';
export {
  CORRECTION_REASONS,
  CORRECTION_RULES,
  CORRECTION_RULE_SETS,
  REPORTED_RULES,
  correctionCount,
  estimateCorrections,
  estimateUnderEveryRuleSet,
  splitUnits,
  type Correction,
  type CorrectionEstimate,
  type CorrectionInput,
  type CorrectionReason,
  type CorrectionRules,
  type CorrectionRuleSet,
} from './corrections';
export { EvalError, type EvalErrorCode } from './errors';
export { formatEvalReport } from './format';
export { adjustedRandIndex } from './metrics/ari';
export { bcubed, harmonicMean, type BCubedScores } from './metrics/bcubed';
export {
  alignClusterings,
  concatAlignments,
  type AlignedClusterings,
  type Cluster,
} from './metrics/clustering';
export { isNoise, mergeErrors, splitErrors, type ClusterError, type Fragment } from './metrics/errors';
export {
  highConfidenceStats,
  poolHighConfidence,
  type HighConfidenceStats,
  type ScoredPrediction,
} from './metrics/confidence';
export { matchClusters, type ClusterMatch, type ClusterMatching } from './metrics/matching';
export {
  acceptedNameCount,
  acceptedNameRate,
  isAcceptedName,
  nameKey,
  type AcceptedNames,
} from './metrics/names';
export { evaluatePage, type PageEvaluation } from './page';
export {
  analysedPrediction,
  componentClusters,
  componentPredictor,
  type ClusterStructure,
  type PredictedCluster,
  type Prediction,
  type Predictor,
} from './prediction';
export {
  hasChanges,
  hasReviewedData,
  labelChanges,
  nameReviewStats,
  poolNameReview,
  resolveVerdict,
  verdictApplies,
  unmatchedHigh,
  type LabelChanges,
  type NameReviewStats,
  type PageNameReviewInput,
  type VerdictResolution,
} from './review';
export { truthClusters, type TruthCluster } from './truth';
