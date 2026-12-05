import { z } from 'zod';

/**
 * Version of the snapshot format below. Bump it on any change that would make
 * an old reader misread a new snapshot (or the reverse). 2: the text
 * attributes `alt` and `title` are kept (see KEPT_ATTRIBUTES).
 */
export const SNAPSHOT_VERSION = 2;

/**
 * Versions this reader accepts. Each version only added optional facts to
 * the one before, so an older snapshot is a valid newer one with those facts
 * absent: frozen corpus snapshots (version 1) are read as they are, never
 * re-captured, because their labels point at their node ids.
 */
export const READABLE_SNAPSHOT_VERSIONS = [1, SNAPSHOT_VERSION] as const;

/** Longest `text.sample` a snapshot may carry. */
export const TEXT_SAMPLE_MAX_LENGTH = 40;

const count = z.number().int().nonnegative();
const nodeId = count;
const px = z.number().int();

export const TEXT_KINDS = ['none', 'short', 'long', 'price', 'number', 'date'] as const;
export const LEAF_KINDS = ['text', 'img', 'svg', 'video', 'input', 'iframe', 'canvas'] as const;
export const HIDDEN_KINDS = ['dialog', 'menu', 'popover'] as const;
export const RADIUS_BUCKETS = ['0', '1-4', '5-12', '13+', 'pill'] as const;
export const CURSOR_KINDS = ['pointer', 'text', 'default', 'not-allowed'] as const;
export const WIDTH_RELATIONS = ['fill', 'fraction', 'intrinsic'] as const;
export const BACKGROUND_IMAGE_KINDS = ['none', 'url', 'gradient'] as const;

export const textSummarySchema = z.object({
  kind: z.enum(TEXT_KINDS),
  /** Length of the node's own whitespace-collapsed text, in UTF-16 code units. */
  len: count,
  /** The text's first characters. Absent when there is no text or the scan redacts text. */
  sample: z.string().max(TEXT_SAMPLE_MAX_LENGTH).optional(),
});

/**
 * Computed style, quantised so sub-pixel and rounding noise disappears and two
 * instances of one component compare equal. Lengths are CSS px.
 */
export const styleVectorSchema = z.object({
  /** `display`, with the flex direction for flex boxes: `flex-col`, `inline-flex-row`, `grid`, ... */
  display: z.string(),
  position: z.string(),
  /** [row, column], rounded to 4 px. */
  gap: z.tuple([px, px]),
  /** [top, right, bottom, left], rounded to 4 px. */
  padding: z.tuple([px, px, px, px]),
  /** [top, right, bottom, left], rounded to 1 px. */
  borderWidth: z.tuple([px, px, px, px]),
  /** The first side's style that is not `none`, else `none`. */
  borderStyle: z.string(),
  /** Largest corner radius. `13+` covers large radii that are not pills. */
  borderRadius: z.enum(RADIUS_BUCKETS),
  boxShadow: z.boolean(),
  /** Colours are kept exactly as computed; perceptual comparison happens in the engine. */
  backgroundColor: z.string(),
  backgroundImage: z.enum(BACKGROUND_IMAGE_KINDS),
  color: z.string(),
  opacity: z.number().min(0).max(1),
  /** First family in the stack, lower case, unquoted. */
  fontFamily: z.string(),
  fontSize: z.number().nonnegative(),
  /** In hundreds: 400, 700, ... */
  fontWeight: count,
  /** line-height / font-size to 0.1, or null for `normal`. */
  lineHeight: z.number().nonnegative().nullable(),
  textTransform: z.string(),
  textAlign: z.string(),
  cursor: z.enum(CURSOR_KINDS),
  /** Border-box width relative to the parent's content box. */
  width: z.enum(WIDTH_RELATIONS),
  /** round(log2(width / height)); null when either side is 0. */
  aspect: z.number().int().nullable(),
});

/**
 * Attributes kept verbatim; everything else is dropped at extraction time.
 * `alt` and `title` are text a person reads (an icon's alternative, a
 * control's tooltip), so they are kept like text samples: whitespace-collapsed,
 * cut to TEXT_SAMPLE_MAX_LENGTH and left out when the scan redacts text.
 */
export const KEPT_ATTRIBUTES = ['type', 'href', 'aria-label', 'data-testid', 'name', 'alt', 'title'] as const;

/** The kept attributes that are page text rather than markup (see KEPT_ATTRIBUTES). */
export const TEXT_ATTRIBUTES = [
  'alt',
  'title',
] as const satisfies readonly (typeof KEPT_ATTRIBUTES)[number][];

export const nodeRecordSchema = z.object({
  /** Index in `Snapshot.nodes`. Nodes are pre-ordered: a subtree is contiguous and follows its root. */
  id: nodeId,
  /** Parent's id, or -1 for the root. Always smaller than `id`. */
  parent: z.number().int().min(-1),
  depth: count,
  /** Lower-case local name, custom elements included: `div`, `product-card`. */
  tag: z.string().min(1),
  /** Explicit ARIA role (first token), else the implicit role of the element, else null. */
  role: z.string().nullable(),
  /** Raw class list, in document order; normalisation happens in the engine. */
  classes: z.array(z.string()),
  attrs: z.partialRecord(z.enum(KEPT_ATTRIBUTES), z.string()),
  /** [x, y, width, height] of the border box in document coordinates, rounded to whole px. */
  rect: z.tuple([px, px, px, px]),
  text: textSummarySchema,
  leaf: z.enum(LEAF_KINDS).nullable(),
  /** Present only for nodes selected for pass 2 (repeated structure, landmarks, interactive). */
  style: styleVectorSchema.optional(),
  /** Style-scope ids from data-v-*, _ngcontent-*, _nghost-*, svelte-* and sc-*; sorted. */
  scope: z.array(z.string()),
  /** Set on a hidden dialog, menu or popover and on every node inside it. */
  hidden: z.enum(HIDDEN_KINDS).optional(),
  /** Frame index; absent means the top frame (0), the only one captured so far. */
  frame: count.optional(),
  /** Id of the nearest shadow host, when the node lives in a shadow tree. */
  shadowHost: nodeId.optional(),
  /**
   * Further siblings with the same structure that follow this node and were
   * counted but not extracted (long runs keep only their first items).
   */
  repeatsOmitted: z.number().int().positive().optional(),
});

const durationMs = z.number().nonnegative();

export const snapshotMetaSchema = z.object({
  snapshotVersion: z.literal(READABLE_SNAPSHOT_VERSIONS),
  extractorVersion: z.string().min(1),
  url: z.string(),
  viewport: z.object({ width: count, height: count }),
  devicePixelRatio: z.number().positive(),
  /** Scrollable size of the document when extraction started. */
  documentSize: z.object({ width: count, height: count }),
  counts: z.object({
    /** Records in `nodes`. */
    nodes: count,
    /** Elements examined, including ones dropped as invisible and run tails. */
    visited: count,
    /** Nodes that carry a style vector. */
    styled: count,
    /** Sum of `repeatsOmitted` over all nodes. */
    omitted: count,
    /** Shadow roots walked, closed ones included where the host can reach them. */
    shadowRoots: count,
  }),
  /** The element cap was hit, so `nodes` covers only the start of the document. */
  truncated: z.boolean(),
  /** False when the page was still loading or mutating when the stability wait gave up. */
  settled: z.boolean(),
  /** Wall-clock time per phase, in ms. `deepScan` is 0 unless a deep scan ran. */
  durations: z.object({
    stabilise: durationMs,
    deepScan: durationMs,
    structure: durationMs,
    styles: durationMs,
    total: durationMs,
  }),
});

export const snapshotSchema = z.object({
  meta: snapshotMetaSchema,
  nodes: z.array(nodeRecordSchema),
});

export type TextKind = (typeof TEXT_KINDS)[number];
export type LeafKind = (typeof LEAF_KINDS)[number];
export type HiddenKind = (typeof HIDDEN_KINDS)[number];
export type RadiusBucket = (typeof RADIUS_BUCKETS)[number];
export type CursorKind = (typeof CURSOR_KINDS)[number];
export type WidthRelation = (typeof WIDTH_RELATIONS)[number];
export type BackgroundImageKind = (typeof BACKGROUND_IMAGE_KINDS)[number];
export type KeptAttribute = (typeof KEPT_ATTRIBUTES)[number];
export type TextAttribute = (typeof TEXT_ATTRIBUTES)[number];
export type TextSummary = z.infer<typeof textSummarySchema>;
export type StyleVector = z.infer<typeof styleVectorSchema>;
export type NodeRecord = z.infer<typeof nodeRecordSchema>;
export type SnapshotMeta = z.infer<typeof snapshotMetaSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
