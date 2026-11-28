export type EvalErrorCode =
  /** A labels file does not fit the snapshot it is evaluated against. */
  | 'labels_mismatch'
  /** Two components label the same visible box (a wrapper and its child, say). */
  | 'labels_conflict'
  /** The baseline file is malformed. */
  | 'baseline_invalid';

/** A failure the evaluation reports on purpose. Anything else thrown is a bug. */
export class EvalError extends Error {
  override readonly name = 'EvalError';

  constructor(
    readonly code: EvalErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}
