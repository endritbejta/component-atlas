import { analyzeSnapshot, EngineError } from '@component-atlas/engine';
import {
  handleOperation,
  OperationError,
  type Transport,
  type Unsubscribe,
} from '@component-atlas/messaging';
import { analyzeOperation } from '@component-atlas/schema';

/**
 * Serves the engine on `transport`: the worker entry hands it the worker's own
 * scope, tests hand it one end of an in-memory pair. The engine itself stays
 * pure; this is the only place that knows it is being called remotely.
 */
export function serveEngine(transport: Transport): Unsubscribe {
  return handleOperation(transport, analyzeOperation, ({ snapshot }) => {
    try {
      return analyzeSnapshot(snapshot);
    } catch (error) {
      // The engine's one caller-facing failure; anything else it throws is a bug (`internal`).
      if (error instanceof EngineError && error.code === 'invalid_snapshot') {
        throw new OperationError('invalid_snapshot', error.message);
      }
      throw error;
    }
  });
}
