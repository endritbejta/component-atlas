// `pnpm atlas`: engine reports over fixture snapshots. The fixture loader is
// shared with the eval harness (task 4).
export { classCensus, formatClassCensus, type ClassCensus } from './class-census';
export { AtlasError, type AtlasErrorCode } from './errors';
export { DEFAULT_PAGES_DIR, listFixtureDirs, loadFixture, type Fixture } from './fixtures';
export { formatCorpusSummary, formatPageReport, type PageReportOptions, type SummaryRow } from './format';
export { selectorHint } from './selector';
