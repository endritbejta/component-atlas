import { z } from 'zod';
import { pageAnalysisSchema } from './analysis';
import { defineOperation, type ErrorCodeOf } from './operation';
import { snapshotSchema } from './snapshot';

/**
 * Runs the engine on a snapshot. The side panel calls it on the engine's Web
 * Worker: page CSP can forbid workers in content scripts, while the panel runs
 * on the extension's own origin.
 */
export const analyzeOperation = defineOperation('analyze', {
  request: z.object({ snapshot: snapshotSchema }),
  progress: z.never(),
  result: pageAnalysisSchema,
  errorCodes: [
    /** The node list breaks the snapshot invariants (ids, pre-order, contiguous subtrees). */
    'invalid_snapshot',
  ],
});

export type AnalyzeErrorCode = ErrorCodeOf<typeof analyzeOperation>;
