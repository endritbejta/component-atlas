import type { AnyOperation, ProgressOf, RequestOf, ResultOf } from '@component-atlas/schema';
import { OperationError, toOperationError } from './operation-error';
import { reportToConsole, type ProtocolErrorReporter, type Transport } from './transport';
import { onEnvelope, post, type Envelope } from './wire';

export interface HandlerContext<Op extends AnyOperation> {
  reportProgress: (progress: ProgressOf<Op>) => void;
  /** Aborted when the caller cancels or disconnects. Long handlers must check it. */
  signal: AbortSignal;
}

/** May answer synchronously; a synchronous throw is reported like a rejection. */
export type OperationHandler<Op extends AnyOperation> = (
  request: RequestOf<Op>,
  context: HandlerContext<Op>,
) => ResultOf<Op> | Promise<ResultOf<Op>>;

/**
 * Serves `operation` on `transport`: runs `handler` for each start message and
 * sends back its progress, its result, or its error. Errors that are not
 * OperationErrors are reported as `internal`. Several requests may run at once.
 */
export function handleOperation<Op extends AnyOperation>(
  transport: Transport,
  operation: Op,
  handler: OperationHandler<Op>,
  { onProtocolError = reportToConsole }: { onProtocolError?: ProtocolErrorReporter } = {},
) {
  const running = new Map<string, AbortController>();
  let closed = false;
  const send = (envelope: Envelope) => {
    post(transport, operation.toCaller, operation, envelope);
  };

  async function run(requestId: string, request: RequestOf<Op>) {
    const controller = new AbortController();
    running.set(requestId, controller);
    const { signal } = controller;
    try {
      const result = await handler(request, {
        signal,
        reportProgress: (payload) => {
          if (!signal.aborted) send({ kind: 'progress', requestId, payload });
        },
      });
      if (signal.aborted) throw new OperationError('cancelled', 'Cancelled.');
      send({ kind: 'done', requestId, payload: result });
    } catch (thrown) {
      if (closed) return; // the caller is gone; there is no one left to tell
      const error = signal.aborted
        ? new OperationError('cancelled', 'Cancelled.')
        : toOperationError(operation, thrown);
      send({ kind: 'error', requestId, code: error.code, message: error.message });
    } finally {
      running.delete(requestId);
    }
  }

  const stopListening = onEnvelope(transport, operation, operation.toHandler, onProtocolError, (envelope) => {
    if (envelope.kind === 'start') {
      // Payload types are erased in the envelope; the schema already validated them.
      run(envelope.requestId, envelope.payload as RequestOf<Op>).catch((error: unknown) => {
        // Only reachable if posting the error itself failed, e.g. the port died mid-send.
        console.error(`[component-atlas] ${operation.name}: could not report a failure`, error);
      });
    } else if (envelope.kind === 'cancel') running.get(envelope.requestId)?.abort();
  });
  const stopWatchingClose = transport.onClose(() => {
    closed = true;
    for (const controller of running.values()) controller.abort();
  });

  return () => {
    stopListening();
    stopWatchingClose();
  };
}
