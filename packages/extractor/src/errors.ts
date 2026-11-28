export type ExtractorErrorCode =
  /** The AbortSignal passed to extractSnapshot fired. */
  'cancelled';

/** A failure the extractor reports on purpose. Anything else thrown is a bug. */
export class ExtractorError extends Error {
  override readonly name = 'ExtractorError';

  constructor(
    readonly code: ExtractorErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export function throwIfCancelled(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new ExtractorError('cancelled', 'Extraction cancelled.');
}
