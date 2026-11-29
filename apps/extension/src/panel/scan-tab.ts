import { callOperation } from '@component-atlas/messaging';
import { scanOperation, type ScanPhase, type ScanRequest, type Snapshot } from '@component-atlas/schema';
import type { PageConnection } from './page-connection';
import { SnapshotAssembler } from './snapshot-assembler';

export type ScanStep =
  | { stage: 'extracting'; phase: ScanPhase; done: number }
  | { stage: 'receiving'; nodes: number }
  | { stage: 'analysing'; nodes: number };

export interface ScanTabOptions {
  signal?: AbortSignal;
  onStep?: (step: ScanStep) => void;
}

export interface ScannedSnapshot {
  scanId: string;
  snapshot: Snapshot;
}

/** Runs one scan over `connection` and reassembles the snapshot from its chunks. */
export async function scanTab(
  connection: PageConnection,
  request: ScanRequest,
  { signal, onStep }: ScanTabOptions = {},
): Promise<ScannedSnapshot> {
  const assembler = new SnapshotAssembler();
  // A broken chunk stream must end the scan, but onProgress runs inside the
  // port's listener where a throw would go nowhere: abort, then report it.
  const broken = new AbortController();
  let streamError: unknown;
  const result = await callOperation(connection.transport, scanOperation, request, {
    signal: signal ? AbortSignal.any([signal, broken.signal]) : broken.signal,
    onProgress: (progress) => {
      if (progress.kind === 'phase') {
        onStep?.({ stage: 'extracting', phase: progress.phase, done: progress.done });
        return;
      }
      try {
        assembler.addChunk(progress.seq, progress.nodes);
        onStep?.({ stage: 'receiving', nodes: assembler.nodeCount });
      } catch (error) {
        streamError = error;
        broken.abort();
      }
    },
  }).catch((error: unknown) => {
    throw streamError ?? error;
  });
  return { scanId: result.scanId, snapshot: assembler.finish(result) };
}
