export type AtlasErrorCode =
  /** The command line is malformed. */
  | 'bad_args'
  /** A fixture directory has no readable, valid snapshot. */
  | 'fixture_unreadable'
  /** A labels file, the eval corpus manifest or the baseline is malformed or does not fit its snapshot. */
  | 'labels_invalid';

export class AtlasError extends Error {
  override readonly name = 'AtlasError';

  constructor(
    readonly code: AtlasErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}
