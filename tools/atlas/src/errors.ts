export type AtlasErrorCode =
  /** The command line is malformed. */
  | 'bad_args'
  /** A fixture directory has no readable, valid snapshot. */
  | 'fixture_unreadable';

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
