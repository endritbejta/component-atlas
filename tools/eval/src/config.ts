/**
 * Every threshold the evaluation applies, in one place. Changing one changes
 * what counts as a regression, so it is a deliberate, reviewed edit.
 */
export interface EvalThresholds {
  /** A predicted and a true cluster match when their Jaccard overlap is at least this. */
  readonly matchJaccard: number;
  /** Worst split and merge errors listed per page. */
  readonly topErrors: number;
  /** The run fails when the macro F1 over all compared pages drops by more than this. */
  readonly maxOverallF1Drop: number;
  /** The run fails when any single page's F1 drops by more than this. */
  readonly maxPageF1Drop: number;
}

/** Plan §13: fail on an overall F1 drop over 0.02 or a single-page drop over 0.05. */
export const DEFAULT_THRESHOLDS: EvalThresholds = {
  matchJaccard: 0.5,
  topErrors: 3,
  maxOverallF1Drop: 0.02,
  maxPageF1Drop: 0.05,
};

/** Decimal places metrics are stored with in the baseline: enough for 0.02 rules, few enough to diff. */
export const BASELINE_PRECISION = 4;
