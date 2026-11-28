import { z } from 'zod';

/**
 * The engine's result for one snapshot. It crosses package boundaries (engine
 * → CLI and eval today, Web Worker → side panel in task 5), so it is defined
 * here with a schema, like the snapshot itself.
 */

const count = z.number().int().nonnegative();
const nodeId = count;
const durationMs = z.number().nonnegative();
/** 64-bit hash, 16 lower-case hex digits. */
const hash = z.string().regex(/^[0-9a-f]{16}$/);

/** Why a logical node did not become a candidate (plan §6.4). */
export const REJECTION_REASONS = [
  /** Inside a closed dialog, menu or popover: nothing on screen to point at. */
  'hidden',
  /** Under the minimum area. */
  'too_small',
  /** Subtree over the size cap and not a landmark. */
  'too_large',
  /** A text-only element with no box styling: typography, not a component. */
  'plain_text',
  /** No box styling, not interactive or semantic, fewer than two children, not a custom element. */
  'not_meaningful',
] as const;

/**
 * Exact atom: candidates with the same shape hash and coarse style signature.
 * Approximate clustering (later) merges atoms; it never splits one.
 */
export const atomSchema = z.object({
  /** Stable: derived from the grouping key, so the same component keeps its id across scans. */
  id: hash,
  shapeHash: hash,
  /** Readable coarse style of the root, e.g. `bg:fff fg:333 bd:box r:5-12 sh:1 fs:m fw:4 op:1`. */
  styleSignature: z.string().min(1),
  /** Human-readable structure of the first instance, e.g. `article(img, div(h3, span[price]), button)`. */
  descriptor: z.string().min(1),
  tag: z.string().min(1),
  role: z.string().nullable(),
  landmark: z.boolean(),
  /** Instances recorded in the snapshot plus run tails the extractor counted but omitted. */
  instanceCount: count,
  /** Node ids of the recorded instances (the innermost node of each collapsed wrapper chain), ascending. */
  instances: z.array(nodeId).min(1),
  /** Normalised class tokens every instance carries, sorted. */
  classTokens: z.array(z.string()),
  /** Style-scope ids every instance carries, sorted. */
  scopeIds: z.array(z.string()),
});

export const pageAnalysisSchema = z.object({
  engineVersion: z.string().min(1),
  counts: z.object({
    /** Records in the snapshot. */
    nodes: count,
    /** Nodes left after wrapper collapsing. */
    logicalNodes: count,
    candidates: count,
    /** Distinct (shape hash, style signature) groups among the candidates. */
    groups: count,
    /** Groups kept as atoms: two or more instances, or a landmark. */
    atoms: count,
  }),
  /** Logical nodes rejected as candidates, by reason. */
  rejected: z.record(z.enum(REJECTION_REASONS), count),
  /** Wall-clock time per phase, in ms. The only non-deterministic part of the result. */
  timings: z.object({
    tree: durationMs,
    candidates: durationMs,
    fingerprints: durationMs,
    atoms: durationMs,
    total: durationMs,
  }),
  /** Kept atoms, by instance count (descending), then grouping key (shape hash, then style signature). */
  atoms: z.array(atomSchema),
});

export type RejectionReason = (typeof REJECTION_REASONS)[number];
export type Atom = z.infer<typeof atomSchema>;
export type PageAnalysis = z.infer<typeof pageAnalysisSchema>;
