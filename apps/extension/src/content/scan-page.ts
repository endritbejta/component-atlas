import { OperationError, type OperationHandler } from '@component-atlas/messaging';
import type { scanOperation } from '@component-atlas/schema';
import { SCAN_CHUNK_SIZE } from '../config';
import { countElements } from './count-elements';

const yieldToEventLoop = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Handles `scan` in the page: counts elements in chunks, reporting progress
 * between chunks. The reported duration is time spent counting, not wall time,
 * so it doesn't depend on how busy the page's event loop is.
 */
export const scanPage: OperationHandler<typeof scanOperation> = async (
  _request,
  { signal, reportProgress },
) => {
  const counter = countElements(document, SCAN_CHUNK_SIZE);
  let countingMs = 0;

  for (;;) {
    if (signal.aborted) throw new OperationError('cancelled', 'Scan cancelled.');
    const started = performance.now();
    const step = counter.next();
    countingMs += performance.now() - started;

    if (step.done) {
      return { ...step.value, durationMs: Math.round(countingMs * 10) / 10, url: location.href };
    }
    reportProgress({ elementsSoFar: step.value });
    await yieldToEventLoop();
  }
};
