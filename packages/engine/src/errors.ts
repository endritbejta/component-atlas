export type EngineErrorCode =
  /** The node list breaks the snapshot invariants (ids are indices, pre-order, contiguous subtrees). */
  | 'invalid_snapshot'
  /** A settings override is out of range. */
  | 'invalid_settings';

/** A failure the engine reports on purpose. Anything else thrown is a bug. */
export class EngineError extends Error {
  override readonly name = 'EngineError';

  constructor(
    readonly code: EngineErrorCode,
    message: string,
  ) {
    super(message);
  }
}
