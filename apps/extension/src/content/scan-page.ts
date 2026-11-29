import {
  ExtractorError,
  extractPage,
  structuralHash,
  type ExtractorErrorCode,
  type ExtractorHost,
} from '@component-atlas/extractor';
import { OperationError, type OperationHandler } from '@component-atlas/messaging';
import { SCAN_CHUNK_NODES, type ScanErrorCode, type scanOperation } from '@component-atlas/schema';
import type { PageSession } from './page-session';
import { RegistryBuilder } from './registry/element-registry';

/**
 * Builds the `scan` handler for the page: extracts a snapshot, then streams
 * its nodes to the panel in SCAN_CHUNK_NODES chunks, yielding between chunks
 * so serialising a large snapshot never blocks the page for long. Each chunk's
 * nodes are added to the element registry just before it is sent, which
 * spreads that work the same way; the finished registry becomes the session's
 * current scan.
 */
export function createScanHandler(
  host: ExtractorHost,
  session: PageSession,
): OperationHandler<typeof scanOperation> {
  const registryHost = {
    resolveShadowRoot: host.resolveShadowRoot,
    structuralHash: (element: Element) => structuralHash(element, host),
  };

  return async ({ deep, redactText }, { signal, reportProgress }) => {
    const { snapshot, elements, hashes } = await extractPage(document, host, {
      deep,
      redactText,
      signal,
      onProgress: ({ phase, done }) => {
        reportProgress({ kind: 'phase', phase, done });
      },
    }).catch((error: unknown) => {
      throw toScanError(error);
    });

    const scanId = crypto.randomUUID();
    const registry = new RegistryBuilder(scanId, document, registryHost, {
      nodes: snapshot.nodes,
      elements,
      hashes,
    });
    let chunkCount = 0;
    for (let start = 0; start < snapshot.nodes.length; start += SCAN_CHUNK_NODES) {
      if (signal.aborted) throw new OperationError('cancelled', 'Scan cancelled.');
      registry.addUntil(start + SCAN_CHUNK_NODES);
      reportProgress({
        kind: 'chunk',
        seq: chunkCount++,
        nodes: snapshot.nodes.slice(start, start + SCAN_CHUNK_NODES),
      });
      await host.yieldToHost();
    }
    session.adopt(registry.build());
    return { scanId, meta: snapshot.meta, chunkCount };
  };
}

// Record<ExtractorErrorCode, …> makes a new extractor error code without a scan code a type error.
const SCAN_ERROR_CODE: Record<ExtractorErrorCode, ScanErrorCode> = { cancelled: 'cancelled' };

/** Maps the extractor's typed failures onto scan error codes; anything else stays a bug (`internal`). */
function toScanError(error: unknown): unknown {
  if (!(error instanceof ExtractorError)) return error;
  return new OperationError(SCAN_ERROR_CODE[error.code], error.message);
}
