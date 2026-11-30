// Fixture capture: the Playwright side of the extractor, used by the `pnpm capture` CLI and its tests.
export {
  capturePage,
  extractInPage,
  injectExtractor,
  newCaptureContext,
  type CaptureResult,
  type CaptureTarget,
  type Viewport,
} from './capture-page';
export { archivePage, type ArchiveMeta } from './archive-page';
export { DEFAULT_ARCHIVE_DIR, DEFAULT_VIEWPORT, FILES, REPO_ROOT, archiveFiles } from './config';
export { CATEGORIES, Corpus, type Category, type CorpusEntry } from './corpus';
export { CaptureError, type CaptureErrorCode } from './errors';
