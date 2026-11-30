import {
  callOperation,
  workerTransport,
  type ClosableTransport,
  type Transport,
} from '@component-atlas/messaging';
import {
  SCAN_CHUNK_NODES,
  analyzeOperation,
  snapshotChunkOperation,
  type AnalyzeResult,
  type NodeRecord,
  type ScanResult,
  type Snapshot,
} from '@component-atlas/schema';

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

  /** Starts streaming a snapshot to the engine, chunk by chunk, as the page sends it. */
  upload(): SnapshotUpload {
    return new SnapshotUpload(this.#connected().transport);
  }

  /**
   * Analyses a snapshot the caller already holds whole, streamed in
   * SCAN_CHUNK_NODES chunks like a scan's.
   * @throws OperationError with `invalid_snapshot`, `cancelled` or `internal`
   */
  analyze(snapshot: Snapshot, options: { signal?: AbortSignal } = {}): Promise<AnalyzeResult> {
    const upload = this.upload();
    let chunkCount = 0;
    for (let start = 0; start < snapshot.nodes.length; start += SCAN_CHUNK_NODES) {
      upload.add(chunkCount++, snapshot.nodes.slice(start, start + SCAN_CHUNK_NODES));
    }
    return upload.analyze({ meta: snapshot.meta, chunkCount }, options);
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

/**
 * One snapshot on its way to the engine. Each chunk is posted as it arrives,
 * so no message, validation or copy ever covers the whole snapshot. All calls
 * go over the connection the upload started on: if it is lost, `analyze`
 * rejects instead of asking a new worker for a snapshot it never received.
 */
export class SnapshotUpload {
  readonly #snapshotId = crypto.randomUUID();
  readonly #received: Promise<unknown>[] = [];

  constructor(private readonly transport: Transport) {}

  /** Sends chunk `seq`; chunks must be added in order. A failure surfaces from `analyze`. */
  add(seq: number, nodes: NodeRecord[]): void {
    const received = callOperation(this.transport, snapshotChunkOperation, {
      snapshotId: this.#snapshotId,
      seq,
      nodes,
    });
    // Observed by `analyze`; until then, a rejection must not count as unhandled.
    received.catch(() => undefined);
    this.#received.push(received);
  }

  /**
   * Analyses the snapshot once every chunk has arrived.
   * @throws OperationError with `invalid_snapshot`, `cancelled` or `internal`
   */
  async analyze(
    { meta, chunkCount }: Pick<ScanResult, 'meta' | 'chunkCount'>,
    { signal }: { signal?: AbortSignal } = {},
  ): Promise<AnalyzeResult> {
    await Promise.all(this.#received);
    return callOperation(
      this.transport,
      analyzeOperation,
      { snapshotId: this.#snapshotId, meta, chunkCount },
      signal ? { signal } : {},
    );
  }
}
