export type CaptureErrorCode =
  /** The command line or the corpus file is malformed. */
  | 'bad_args'
  /** The page did not load. */
  | 'navigation_failed'
  /** The extractor threw in the page, or returned something that is not a valid snapshot. */
  | 'extraction_failed';

export class CaptureError extends Error {
  override readonly name = 'CaptureError';

  constructor(
    readonly code: CaptureErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}
