// DOM -> Snapshot extraction. Runs in the extension's content script and, bundled, in Playwright.
export { EXTRACTOR_VERSION } from './config';
export { ExtractorError, type ExtractorErrorCode } from './errors';
export {
  extractPage,
  extractSnapshot,
  structuralHash,
  type ExtractOptions,
  type ExtractProgress,
  type PageExtraction,
} from './extract';
export {
  createPageHost,
  openShadowRootsOnly,
  performanceClock,
  yieldToEventLoop,
  type Clock,
  type ExtractorHost,
} from './host';
