import { z } from 'zod';
import {
  defineOperation,
  type ErrorCodeOf,
  type ProgressOf,
  type RequestOf,
  type ResultOf,
} from './operation';
import { nodeRecordSchema, snapshotMetaSchema } from './snapshot';

/**
 * Nodes per `chunk` progress message. Each chunk costs a task on the page
 * (validate, post) and one in the panel (validate on arrival, relay to the
 * engine's worker), so this bounds both. At 2,000 the panel's tasks on a
 * 20,000-element page reached 50-54 ms (task 10's benchmark); at 1,000 the
 * longest is well under the 50 ms budget, and the scan takes no longer.
 */
export const SCAN_CHUNK_NODES = 1000;

export const SCAN_PHASES = ['stabilise', 'deepScan', 'structure', 'styles'] as const;
export type ScanPhase = (typeof SCAN_PHASES)[number];

/** Scan options: what the user picked in the panel, recorded with every saved scan. */
export const scanRequestSchema = z.object({
  /** Scroll through the page first, so lazy content renders. Off by default: infinite scroll. */
  deep: z.boolean(),
  /** Leave text samples out of the snapshot. */
  redactText: z.boolean(),
});

/**
 * Extracts a snapshot of the page. The handler streams the snapshot's nodes as
 * `chunk` progress messages (in `seq` order, `SCAN_CHUNK_NODES` each), then
 * finishes with the snapshot's metadata. The caller reassembles the snapshot.
 */
export const scanOperation = defineOperation('scan', {
  request: scanRequestSchema,
  progress: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('phase'), phase: z.enum(SCAN_PHASES), done: z.number().int().nonnegative() }),
    z.object({
      kind: z.literal('chunk'),
      seq: z.number().int().nonnegative(),
      nodes: z.array(nodeRecordSchema).max(SCAN_CHUNK_NODES),
    }),
  ]),
  result: z.object({
    /**
     * Names this scan on the page. Later page operations (highlight, measure, ...)
     * pass it back, so node ids are never resolved against a newer scan's elements.
     */
    scanId: z.string().min(1),
    meta: snapshotMetaSchema,
    /** Number of chunks sent, so the caller can tell a complete snapshot from a partial one. */
    chunkCount: z.number().int().nonnegative(),
  }),
  errorCodes: [
    /** Chrome never lets extensions script this page (chrome://, the Web Store, other extensions). */
    'restricted_page',
    /** activeTab is not granted for this tab (never clicked, or the tab moved to another origin). */
    'no_access',
  ],
});

export type ScanRequest = RequestOf<typeof scanOperation>;
export type ScanProgress = ProgressOf<typeof scanOperation>;
export type ScanResult = ResultOf<typeof scanOperation>;
export type ScanErrorCode = ErrorCodeOf<typeof scanOperation>;
