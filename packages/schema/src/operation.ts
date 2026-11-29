import { z } from 'zod';

/**
 * Error codes every operation can fail with. Operations add their own on top.
 * `cancelled`: the caller aborted. `internal`: a bug or an unexpected failure.
 */
export const BASE_ERROR_CODES = ['cancelled', 'internal'] as const;
export type BaseErrorCode = (typeof BASE_ERROR_CODES)[number];

/** An operation's own codes; it may have none beyond the base ones. */
type ErrorCodeTuple = readonly string[];

/**
 * An operation is one request/progress/result exchange between two contexts
 * (side panel <-> content script, panel <-> worker, ...). Defining it once gives
 * the wire schemas for both directions, so every caller validates the same way.
 *
 * Wire messages are `{ type: '<name>.<kind>', requestId, ... }`, where kind is
 * start | cancel (caller -> handler) or progress | done | error (handler -> caller).
 */
export function defineOperation<
  const Name extends string,
  Request extends z.ZodType,
  Progress extends z.ZodType,
  Result extends z.ZodType,
  const Codes extends ErrorCodeTuple,
>(name: Name, def: { request: Request; progress: Progress; result: Result; errorCodes: Codes }) {
  const requestId = z.string().min(1);
  const type = <Kind extends string>(kind: Kind) => z.literal(`${name}.${kind}`);
  const errorCode = z.enum([...BASE_ERROR_CODES, ...def.errorCodes]);

  const start = z.object({ type: type('start'), requestId, payload: def.request });
  const cancel = z.object({ type: type('cancel'), requestId });
  const progress = z.object({ type: type('progress'), requestId, payload: def.progress });
  const done = z.object({ type: type('done'), requestId, payload: def.result });
  const error = z.object({ type: type('error'), requestId, code: errorCode, message: z.string() });

  return {
    name,
    errorCode,
    /** Messages the caller sends to the handler. */
    toHandler: z.discriminatedUnion('type', [start, cancel]),
    /** Messages the handler sends back to the caller. */
    toCaller: z.discriminatedUnion('type', [progress, done, error]),
  };
}

/** Any operation built by `defineOperation`. */
export type AnyOperation = ReturnType<
  typeof defineOperation<string, z.ZodType, z.ZodType, z.ZodType, ErrorCodeTuple>
>;

export type RequestOf<Op extends AnyOperation> = Extract<
  z.infer<Op['toHandler']>,
  { payload: unknown }
>['payload'];
export type ProgressOf<Op extends AnyOperation> = Extract<
  z.infer<Op['toCaller']>,
  { type: `${string}.progress` }
>['payload'];
export type ResultOf<Op extends AnyOperation> = Extract<
  z.infer<Op['toCaller']>,
  { type: `${string}.done` }
>['payload'];
export type ErrorCodeOf<Op extends AnyOperation> = z.infer<Op['errorCode']>;
export type ToHandlerMessage<Op extends AnyOperation> = z.infer<Op['toHandler']>;
export type ToCallerMessage<Op extends AnyOperation> = z.infer<Op['toCaller']>;
