import { callOperation } from '@component-atlas/messaging';
import { scanOperation, type ScanPhase, type ScanRequest, type Snapshot } from '@component-atlas/schema';
import { SCAN_PORT_NAME } from '../config';
import { chromePortTransport } from '../messaging/chrome-port-transport';
import { injectScanner } from './inject-scanner';
import { SnapshotAssembler } from './snapshot-assembler';

export type ScanStep =
  { stage: 'extracting'; phase: ScanPhase; done: number } | { stage: 'receiving'; nodes: number };

export interface ScanTabOptions {
  signal?: AbortSignal;
  onStep?: (step: ScanStep) => void;
}

/** Injects the scanner into `tabId`, runs one scan over a fresh port and reassembles the snapshot. */
export async function scanTab(
  tabId: number,
  request: ScanRequest,
  { signal, onStep }: ScanTabOptions = {},
): Promise<Snapshot> {
  await injectScanner(tabId);
  const port = chrome.tabs.connect(tabId, { name: SCAN_PORT_NAME, frameId: 0 });
  const assembler = new SnapshotAssembler();
  // A broken chunk stream must end the scan, but onProgress runs inside the
  // port's listener where a throw would go nowhere: abort, then report it.
  const broken = new AbortController();
  let streamError: unknown;
  try {
    const result = await callOperation(chromePortTransport(port), scanOperation, request, {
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
    return assembler.finish(result);
  } finally {
    port.disconnect();
  }
}
