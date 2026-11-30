import { z } from 'zod';
import { hash64Schema, pageAnalysisSchema } from './analysis';
import { snapshotStatsSchema } from './history';
import { defineOperation, type ErrorCodeOf, type RequestOf, type ResultOf } from './operation';
import { SCAN_CHUNK_NODES } from './scan';
import { nodeRecordSchema, snapshotMetaSchema } from './snapshot';

/*
 * The side panel runs the engine on a Web Worker: page CSP can forbid workers
 * in content scripts, while the panel runs on the extension's own origin.
 *
 * The snapshot reaches the worker in the chunks it left the page in: the panel
 * relays each `scan` chunk as a `snapshot.chunk` call as it arrives, then
 * `analyze` names the streamed snapshot. Sending the assembled snapshot in one
 * message cost the panel one main-thread task that grew with the page
 * (validating and cloning 20,000 nodes took about 110 ms); per chunk, the cost
 * is bounded by SCAN_CHUNK_NODES.
 */

/** Names one streamed snapshot; the worker keeps at most one that is not analysed yet. */
const snapshotIdSchema = z.string().min(1);

/**
 * Hands the engine the next chunk of a snapshot, in `seq` order. A chunk of a
 * new `snapshotId` drops any earlier snapshot that was never analysed (a
 * cancelled scan), so an abandoned stream costs nothing for long.
 */
export const snapshotChunkOperation = defineOperation('snapshot.chunk', {
  request: z.object({
    snapshotId: snapshotIdSchema,
    seq: z.number().int().nonnegative(),
    nodes: z.array(nodeRecordSchema).max(SCAN_CHUNK_NODES),
  }),
  progress: z.never(),
  /** Nodes of this snapshot received so far. */
  result: z.object({ nodes: z.number().int().nonnegative() }),
  errorCodes: [],
});

/** What the panel's history keeps about a snapshot, computed where its nodes are: in the worker. */
export const snapshotFactsSchema = z.object({
  /** The first 64 bits of SHA-256 over the node records as JSON. */
  hash: hash64Schema,
  stats: snapshotStatsSchema,
});

/**
 * Runs the engine on a streamed snapshot, once all `chunkCount` chunks have
 * been sent. `internal` when the stream is incomplete or out of order.
 */
export const analyzeOperation = defineOperation('analyze', {
  request: z.object({
    snapshotId: snapshotIdSchema,
    meta: snapshotMetaSchema,
    chunkCount: z.number().int().nonnegative(),
  }),
  progress: z.never(),
  result: z.object({ analysis: pageAnalysisSchema, snapshot: snapshotFactsSchema }),
  errorCodes: [
    /** The node list breaks the snapshot invariants (ids, pre-order, contiguous subtrees). */
    'invalid_snapshot',
  ],
});

export type AnalyzeRequest = RequestOf<typeof analyzeOperation>;
export type AnalyzeResult = ResultOf<typeof analyzeOperation>;
export type AnalyzeErrorCode = ErrorCodeOf<typeof analyzeOperation>;
export type SnapshotFacts = z.infer<typeof snapshotFactsSchema>;
