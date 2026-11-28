import type { AnyOperation, BaseErrorCode, ErrorCodeOf } from '@component-atlas/schema';

/** A failure with one of an operation's typed error codes. Crosses the wire as a `<op>.error` message. */
export class OperationError<Code extends string = string> extends Error {
  override readonly name = 'OperationError';

  constructor(
    readonly code: Code,
    message: string,
  ) {
    super(message);
  }
}

/** Narrows `error` to an OperationError carrying one of `operation`'s codes. */
export function isOperationError<Op extends AnyOperation>(
  operation: Op,
  error: unknown,
): error is OperationError<ErrorCodeOf<Op>> {
  return error instanceof OperationError && operation.errorCode.safeParse(error.code).success;
}

/** Converts anything thrown into an OperationError, keeping known codes and mapping the rest to `internal`. */
export function toOperationError<Op extends AnyOperation>(
  operation: Op,
  error: unknown,
): OperationError<ErrorCodeOf<Op> | BaseErrorCode> {
  if (isOperationError(operation, error)) return error;
  return new OperationError('internal', error instanceof Error ? error.message : String(error));
}
