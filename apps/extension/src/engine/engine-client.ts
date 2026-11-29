import {
  callOperation,
  workerTransport,
  type ClosableTransport,
  type Transport,
} from '@component-atlas/messaging';
import { analyzeOperation, type PageAnalysis, type Snapshot } from '@component-atlas/schema';

/** A live channel to an engine, and how to shut it down. */
export interface EngineConnection {
  readonly transport: Transport;
  dispose(): void;
}

/**
 * Starts the engine's Web Worker. A worker that fails to load or throws
 * uncaught never says so over postMessage, so its `error` event closes the
 * transport: pending calls reject instead of hanging.
 */
export function connectEngineWorker(): EngineConnection {
  const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), {
    type: 'module',
    name: 'component-atlas-engine',
  });
  const transport: ClosableTransport = workerTransport(worker);
  worker.addEventListener('error', (event) => {
    transport.close(`Engine worker failed: ${event.message || 'it could not start'}`);
    worker.terminate();
  });
  return {
    transport,
    dispose() {
      transport.close('Engine stopped.');
      worker.terminate();
    },
  };
}

/**
 * The panel's handle on the engine. Connects on first use, and again after a
 * connection is lost (a crashed worker), so one failure never disables analysis
 * for the rest of the panel's life.
 */
export class EngineClient {
  #connection: EngineConnection | null = null;

  constructor(private readonly connect: () => EngineConnection = connectEngineWorker) {}

  /** @throws OperationError with `invalid_snapshot`, `cancelled` or `internal` */
  analyze(snapshot: Snapshot, { signal }: { signal?: AbortSignal } = {}): Promise<PageAnalysis> {
    return callOperation(
      this.#connected().transport,
      analyzeOperation,
      { snapshot },
      signal ? { signal } : {},
    );
  }

  dispose(): void {
    this.#connection?.dispose();
    this.#connection = null;
  }

  #connected(): EngineConnection {
    if (this.#connection) return this.#connection;
    const connection = this.connect();
    connection.transport.onClose(() => {
      if (this.#connection === connection) this.#connection = null;
    });
    this.#connection = connection;
    return connection;
  }
}
