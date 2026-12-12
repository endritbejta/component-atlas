// `pnpm atlas`: engine reports and the detection eval over fixture snapshots.
// It owns the fixture directory layout: snapshots, labels, the eval corpus
// manifest and the baseline. The labelling tool reads and writes through it.
export { classCensus, formatClassCensus, type ClassCensus } from './class-census';
export { AtlasError, type AtlasErrorCode } from './errors';
export { acceptBaseline, runEval, type EvalRun, type EvalRunOptions } from './eval-run';
export { DEFAULT_PAGES_DIR, listFixtureDirs, loadFixture, type Fixture } from './fixtures';
export { formatCorpusSummary, formatPageReport, type PageReportOptions, type SummaryRow } from './format';
export {
  DEFAULT_BASELINE_FILE,
  DEFAULT_EVAL_CORPUS_FILE,
  LABELS_FILE,
  emptyLabels,
  formatJson,
  parseLabels,
  readEvalCorpus,
  readLabels,
  serialiseLabels,
  snapshotSha256,
  writeLabels,
  type StoredLabels,
} from './labels';
export {
  PUBLISHED_SCHEMA_FILE,
  checkPublishedSchema,
  serialiseExportJsonSchema,
  writePublishedSchema,
  type SchemaDrift,
} from './json-schema';
export { selectorHint } from './selector';
export {
  addToLabels,
  newProblems,
  type AdditionResult,
  type AdditionTarget,
  type LabelAddition,
} from './label-add';
export { checkLabels, type LabelProblem, type LabelProblemKind } from './label-check';
export { highNamesToReview, type HighNameCandidate, type NameReviewList } from './name-review';
export {
  DEFAULT_REVIEW_ITEMS_FILE,
  NAME_VERDICTS_FILE,
  REVIEW_FILE,
  readNameVerdicts,
  readPageReview,
  readReviewItems,
  writeNameVerdicts,
  writePageReview,
} from './review-files';
export { snapshotDom } from './snapshot-dom';
