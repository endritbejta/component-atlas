import {
  ExtractorError,
  extractSnapshot,
  type ExtractorErrorCode,
  type ExtractorHost,
} from '@component-atlas/extractor';
import { OperationError, type OperationHandler } from '@component-atlas/messaging';
import { SCAN_CHUNK_NODES, type ScanErrorCode, type scanOperation } from '@component-atlas/schema';

/**
 * Builds the `scan` handler for the page: extracts a snapshot, then streams
 * its nodes to the panel in SCAN_CHUNK_NODES chunks, yielding between chunks
 * so serialising a large snapshot never blocks the page for long.
 */
export function createScanHandler(host: ExtractorHost): OperationHandler<typeof scanOperation> {
  return async ({ deep, redactText }, { signal, reportProgress }) => {
    const snapshot = await extractSnapshot(document, host, {
      deep,
      redactText,
      signal,
      onProgress: ({ phase, done }) => {
        reportProgress({ kind: 'phase', phase, done });
      },
    }).catch((error: unknown) => {
      throw toScanError(error);
    });

    let chunkCount = 0;
    for (let start = 0; start < snapshot.nodes.length; start += SCAN_CHUNK_NODES) {
      if (signal.aborted) throw new OperationError('cancelled', 'Scan cancelled.');
      reportProgress({
        kind: 'chunk',
        seq: chunkCount++,
        nodes: snapshot.nodes.slice(start, start + SCAN_CHUNK_NODES),
      });
      await host.yieldToHost();
    }
    return { meta: snapshot.meta, chunkCount };
  };
}

// Record<ExtractorErrorCode, …> makes a new extractor error code without a scan code a type error.
const SCAN_ERROR_CODE: Record<ExtractorErrorCode, ScanErrorCode> = { cancelled: 'cancelled' };

/** Maps the extractor's typed failures onto scan error codes; anything else stays a bug (`internal`). */
function toScanError(error: unknown): unknown {
  if (!(error instanceof ExtractorError)) return error;
  return new OperationError(SCAN_ERROR_CODE[error.code], error.message);
}
