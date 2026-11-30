import { OperationError, callOperation } from '@component-atlas/messaging';
import {
  scanOperation,
  type NodeRecord,
  type ScanPhase,
  type ScanRequest,
  type ScanResult,
} from '@component-atlas/schema';
import type { PageConnection } from './page-connection';

export type ScanStep =
  | { stage: 'extracting'; phase: ScanPhase; done: number }
  | { stage: 'receiving'; nodes: number }
  | { stage: 'analysing'; nodes: number };

export interface ScanTabOptions {
  signal?: AbortSignal;
  onStep?: (step: ScanStep) => void;
  /**
   * Takes each chunk of the snapshot as it arrives, in `seq` order. The panel
   * relays them to the engine's worker and never assembles the snapshot itself.
   */
  onChunk: (seq: number, nodes: NodeRecord[]) => void;
}

/**
 * Runs one scan over `connection`, handing its chunks to `onChunk`. Resolves
 * with the scan id, the snapshot's metadata and how many chunks were sent,
 * once that many have arrived.
 */
export async function scanTab(
  connection: PageConnection,
  request: ScanRequest,
  { signal, onStep, onChunk }: ScanTabOptions,
): Promise<ScanResult> {
  // A broken chunk stream must end the scan, but onProgress runs inside the
  // port's listener where a throw would go nowhere: abort, then report it.
  const broken = new AbortController();
  let streamError: unknown;
  let chunks = 0;
  let nodes = 0;
  const result = await callOperation(connection.transport, scanOperation, request, {
    signal: signal ? AbortSignal.any([signal, broken.signal]) : broken.signal,
    onProgress: (progress) => {
      if (progress.kind === 'phase') {
        onStep?.({ stage: 'extracting', phase: progress.phase, done: progress.done });
        return;
      }
      try {
        onChunk(progress.seq, progress.nodes);
        chunks++;
        nodes += progress.nodes.length;
        onStep?.({ stage: 'receiving', nodes });
      } catch (error) {
        streamError = error;
        broken.abort();
      }
    },
  }).catch((error: unknown) => {
    throw streamError ?? error;
  });
  if (result.chunkCount !== chunks) {
    throw new OperationError('internal', `Incomplete snapshot: ${chunks}/${result.chunkCount} chunks.`);
  }
  return result;
}
