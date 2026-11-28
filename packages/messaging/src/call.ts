import type { AnyOperation, ProgressOf, RequestOf, ResultOf } from '@component-atlas/schema';
import { OperationError } from './operation-error';
import { reportToConsole, type ProtocolErrorReporter, type Transport } from './transport';
import { onEnvelope, post } from './wire';

export interface CallOptions<Op extends AnyOperation> {
  onProgress?: (progress: ProgressOf<Op>) => void;
  /** Aborting sends `<op>.cancel` and rejects with `cancelled`. */
  signal?: AbortSignal;
  onProtocolError?: ProtocolErrorReporter;
}

/**
 * Runs `operation` on the handler at the other end of `transport`.
 * Resolves with the result, or rejects with an OperationError carrying one of
 * the operation's codes. A dropped connection rejects with `internal`.
 */
export function callOperation<Op extends AnyOperation>(
  transport: Transport,
  operation: Op,
  request: RequestOf<Op>,
  { onProgress, signal, onProtocolError = reportToConsole }: CallOptions<Op> = {},
): Promise<ResultOf<Op>> {
  const requestId = crypto.randomUUID();

  return new Promise<ResultOf<Op>>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new OperationError('cancelled', 'Cancelled before it started.'));
      return;
    }

    const stopListening = onEnvelope(
      transport,
      operation,
      operation.toCaller,
      onProtocolError,
      (envelope) => {
        if (envelope.requestId !== requestId) return;
        // Payloads are untyped in the envelope; the operation's schema validated them on arrival.
        if (envelope.kind === 'progress') {
          onProgress?.(envelope.payload);
        } else if (envelope.kind === 'done') {
          stop();
          resolve(envelope.payload);
        } else if (envelope.kind === 'error') {
          stop();
          reject(new OperationError(envelope.code, envelope.message));
        }
      },
    );
    const stopWatchingClose = transport.onClose((reason) => {
      stop();
      reject(new OperationError('internal', reason));
    });
    const onAbort = () => {
      stop();
      reject(new OperationError('cancelled', 'Cancelled.'));
      // The transport is still open here: a close would already have run stop().
      post(transport, operation.toHandler, operation, { kind: 'cancel', requestId });
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    function stop() {
      stopListening();
      stopWatchingClose();
      signal?.removeEventListener('abort', onAbort);
    }

    try {
      post(transport, operation.toHandler, operation, { kind: 'start', requestId, payload: request });
    } catch (error) {
      // An invalid request or a dead transport: nothing was sent, so undo the subscriptions.
      stop();
      reject(new OperationError('internal', error instanceof Error ? error.message : String(error)));
    }
  });
}
