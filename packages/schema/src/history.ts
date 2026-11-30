import { z } from 'zod';
import { hash64Schema, pageAnalysisSchema } from './analysis';
import { overrideSchema } from './overrides';
import { scanRequestSchema } from './scan';
import { snapshotMetaSchema } from './snapshot';

/**
 * Local history records (plan §7, scaled down to one browser): pages, scans,
 * their analyses and the user's overrides. A site is an origin; it has no
 * record of its own until it has fields of its own. Records are validated
 * against these schemas whenever they are read back, so a stored record that
 * no longer fits is reported instead of reaching the UI.
 */

const count = z.number().int().nonnegative();
const durationMs = z.number().nonnegative();
/** Milliseconds since the epoch, whole. */
const timestamp = z.number().int().nonnegative();
/** 64 bits of a SHA-256 digest, 16 lower-case hex digits. */
const digest = z.string().regex(/^[0-9a-f]{16}$/);

/** `https://shop.example.com`, or `file://` for local files (whose origin is opaque). */
const origin = z.string().min(1);
/** Origin + path: the normalised URL that keys a page; query and fragment are dropped. */
const pageKey = z.string().min(1);

/** Wall-clock time of one scan, in ms, from the click to the analysed result. */
export const scanTimingsSchema = z.object({
  total: durationMs,
  /** In the page: settling, both extraction passes. */
  extract: durationMs,
  /** Injection, the port, and streaming the snapshot's chunks through the panel to the engine's worker. */
  transfer: durationMs,
  /** The engine call: reassembling and hashing the snapshot in the worker, the analysis, and back. */
  analyse: durationMs,
  /** The engine's own share of `analyse`. */
  engine: durationMs,
});

/** What the panel shows about a snapshot, kept so a saved scan can show it without its nodes. */
export const snapshotStatsSchema = z.object({
  elements: count,
  styled: count,
  omitted: count,
  shadowRoots: count,
  /** UTF-8 size of the snapshot as JSON. */
  sizeBytes: count,
  durations: snapshotMetaSchema.shape.durations,
  truncated: z.boolean(),
  settled: z.boolean(),
  viewport: snapshotMetaSchema.shape.viewport,
});

export const pageRecordSchema = z.object({
  key: pageKey,
  origin,
  lastScannedAt: timestamp,
});

/** One scan of one page. Its analysis is stored apart, so listing history never loads analyses. */
export const scanRecordSchema = z.object({
  /** The page script's scan id: unique per scan. */
  id: z.string().min(1),
  pageKey,
  origin,
  scannedAt: timestamp,
  engineVersion: z.string().min(1),
  extractorVersion: z.string().min(1),
  /** The scan options and engine settings that produced it: results compare only within one hash. */
  settingsHash: digest,
  /**
   * The snapshot's node records. Extraction is deterministic, so a live scan
   * with the same hash has the same node ids, and its page can outline this scan.
   */
  snapshotHash: digest,
  request: scanRequestSchema,
  counts: z.object({ components: count, atoms: count, candidates: count }),
  stats: snapshotStatsSchema,
  timings: scanTimingsSchema,
  /**
   * What retention counts: the UTF-8 size of this record and its analysis as
   * JSON, plus the bytes of its thumbnails, which arrive after the scan is saved.
   */
  bytes: count,
});

export const analysisRecordSchema = z.object({
  scanId: z.string().min(1),
  analysis: pageAnalysisSchema,
});

/** Thumbnails are stored, displayed and exported in this one format. */
export const THUMBNAIL_MIME = 'image/webp';

/**
 * A cropped image of one instance, captured from the visible tab. It belongs
 * to the instance's atom, not to a component: components and variants find
 * their thumbnail through their member atoms, so it stays right through
 * renames, merges and splits. It holds page content, so it never leaves the
 * browser unless the user exports it.
 */
export const thumbnailRecordSchema = z.object({
  scanId: z.string().min(1),
  atomId: hash64Schema,
  /** The captured instance: a node id of the scan's snapshot. */
  node: count,
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** The instance is larger than the viewport: the image shows only the part that was in view. */
  partial: z.boolean(),
  mime: z.literal(THUMBNAIL_MIME),
  data: z.instanceof(Uint8Array).refine((data) => data.byteLength > 0, 'empty image'),
  capturedAt: timestamp,
});

/** One entry of a page's override log; `seq` orders the log, and undo removes the highest. */
export const overrideRecordSchema = z.object({
  id: z.string().min(1),
  pageKey,
  origin,
  seq: count,
  createdAt: timestamp,
  override: overrideSchema,
});

export type ScanTimings = z.infer<typeof scanTimingsSchema>;
export type SnapshotStats = z.infer<typeof snapshotStatsSchema>;
export type PageRecord = z.infer<typeof pageRecordSchema>;
export type ScanRecord = z.infer<typeof scanRecordSchema>;
export type AnalysisRecord = z.infer<typeof analysisRecordSchema>;
export type OverrideRecord = z.infer<typeof overrideRecordSchema>;
export type ThumbnailRecord = z.infer<typeof thumbnailRecordSchema>;
