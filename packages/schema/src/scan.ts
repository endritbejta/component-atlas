import { z } from 'zod';
import { defineOperation, type ErrorCodeOf, type ResultOf } from './operation';

/**
 * Task 1's operation: count the elements on the page.
 * Later tasks replace the result with a real snapshot; the exchange stays the same.
 */
export const scanOperation = defineOperation('scan', {
  request: z.object({}),
  progress: z.object({ elementsSoFar: z.number().int().nonnegative() }),
  result: z.object({
    elementCount: z.number().int().nonnegative(),
    shadowRootCount: z.number().int().nonnegative(),
    /** Time spent counting, excluding yields to the page's event loop. */
    durationMs: z.number().nonnegative(),
    url: z.string(),
  }),
  errorCodes: [
    /** Chrome never lets extensions script this page (chrome://, the Web Store, other extensions). */
    'restricted_page',
    /** activeTab is not granted for this tab (never clicked, or the tab moved to another origin). */
    'no_access',
  ],
});

export type ScanResult = ResultOf<typeof scanOperation>;
export type ScanErrorCode = ErrorCodeOf<typeof scanOperation>;
