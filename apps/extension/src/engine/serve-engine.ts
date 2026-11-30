import { analyzeSnapshot, EngineError } from '@component-atlas/engine';
import {
  handleOperation,
  OperationError,
  type Transport,
  type Unsubscribe,
} from '@component-atlas/messaging';
import {
  analyzeOperation,
  snapshotChunkOperation,
  type AnalyzeRequest,
  type NodeRecord,
  type Snapshot,
} from '@component-atlas/schema';
import { SnapshotAssembler } from '../snapshot/snapshot-assembler';
import { snapshotFacts } from '../snapshot/snapshot-facts';

/**
 * The snapshot being streamed in. One at a time: a panel scans one page at a
 * time, and a chunk of a new snapshot drops an unfinished one (a cancelled
 * scan), so an abandoned stream never piles up in the worker.
 */
class SnapshotInbox {
  #pending: { id: string; assembler: SnapshotAssembler } | null = null;

  /** @returns the nodes of this snapshot received so far */
  add(snapshotId: string, seq: number, nodes: readonly NodeRecord[]): number {
    if (this.#pending?.id !== snapshotId)
      this.#pending = { id: snapshotId, assembler: new SnapshotAssembler() };
    this.#pending.assembler.addChunk(seq, nodes);
    return this.#pending.assembler.nodeCount;
  }

  /** Hands over the finished snapshot and forgets it. @throws OperationError `internal` */
  take({ snapshotId, meta, chunkCount }: AnalyzeRequest): Snapshot {
    const pending = this.#pending;
    if (pending?.id === snapshotId) {
      this.#pending = null;
      return pending.assembler.finish({ meta, chunkCount });
    }
    // A snapshot of no nodes streams no chunk at all, so it has nothing pending.
    if (chunkCount === 0) return new SnapshotAssembler().finish({ meta, chunkCount });
    throw new OperationError(
      'internal',
      `No streamed snapshot ${snapshotId}: it was replaced or never sent.`,
    );
  }
}

/**
 * Serves the engine on `transport`: the worker entry hands it the worker's own
 * scope, tests hand it one end of an in-memory pair. The engine itself stays
 * pure; this is the only place that knows it is being called remotely.
 */
export function serveEngine(transport: Transport): Unsubscribe {
  const inbox = new SnapshotInbox();
  const stopChunks = handleOperation(transport, snapshotChunkOperation, ({ snapshotId, seq, nodes }) => ({
    nodes: inbox.add(snapshotId, seq, nodes),
  }));
  const stopAnalyze = handleOperation(transport, analyzeOperation, async (request) => {
    const snapshot = inbox.take(request);
    return { analysis: analyze(snapshot), snapshot: await snapshotFacts(snapshot) };
  });
  return () => {
    stopChunks();
    stopAnalyze();
  };
}

function analyze(snapshot: Snapshot) {
  try {
    return analyzeSnapshot(snapshot);
  } catch (error) {
    // The engine's one caller-facing failure; anything else it throws is a bug (`internal`).
    if (error instanceof EngineError && error.code === 'invalid_snapshot') {
      throw new OperationError('invalid_snapshot', error.message);
    }
    throw error;
  }
}
