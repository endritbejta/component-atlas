export type AtlasErrorCode =
  /** The command line is malformed. */
  | 'bad_args'
  /** A fixture directory has no readable, valid snapshot. */
  | 'fixture_unreadable'
  /** A labels file, the eval corpus manifest or the baseline is malformed or does not fit its snapshot. */
  | 'labels_invalid'
  /** The labels to compare against cannot be read from git (unknown ref, git missing). */
  | 'base_unreadable'
  /** A label edit would break the labels: no node matched, or a new node has a mechanical problem. */
  | 'label_rejected';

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
