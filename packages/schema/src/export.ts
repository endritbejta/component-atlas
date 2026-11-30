import { z } from 'zod';
import { CONFIDENCE_BANDS, NAME_RULES, NAME_STRENGTHS, componentNameSchema, hash64Schema } from './analysis';
import { THUMBNAIL_MIME } from './history';
import { COMPONENT_CATEGORIES } from './labels';

/**
 * The inventory export (plan §8.3): one page's components with the user's
 * overrides applied. It is public from day one, because users build on it, so
 * it is versioned: a breaking change bumps `schemaVersion`, an addition does
 * not. Schemas are strict, so a field the version does not define fails
 * validation instead of being dropped.
 *
 * It carries what the inventory needs and nothing more of the page: no text
 * samples, no node ids, no URL query or fragment. Thumbnails, which show page
 * content, are in it only when the user asks for them.
 *
 * Version 2 added `thumbnails` and the components' `thumbnail`.
 */

export const EXPORT_SCHEMA = 'component-atlas/inventory';
export const EXPORT_SCHEMA_VERSION = 2;

const count = z.number().int().nonnegative();
const ratio = z.number().min(0).max(1);

/** Where a component's name came from: the engine's rules, a rename, or a split's generated name. */
export const NAME_SOURCES = ['engine', 'user', 'split'] as const;

/** What the user changed on a component; empty when it is the engine's as it stands. */
export const COMPONENT_EDITS = ['renamed', 'merged', 'split'] as const;

const exportedVariantSchema = z.strictObject({
  id: hash64Schema,
  label: z.string().min(1),
  differences: z.array(z.string().min(1)),
  instanceCount: count,
});

const exportedPartSchema = z.strictObject({
  id: hash64Schema,
  name: componentNameSchema,
  category: z.enum(COMPONENT_CATEGORIES),
  structure: z.string().min(1),
  instanceCount: count,
  /** Share of the component's instances that contain the part. */
  coverage: ratio,
});

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `data:image/webp;base64,…`: the image itself, so the file stands alone. */
export const THUMBNAIL_DATA_URI_PREFIX = `data:${THUMBNAIL_MIME};base64,`;

/**
 * A pattern rather than `startsWith`, which Zod's JSON Schema output renders
 * as a non-standard `format` that strict validators reject.
 */
const thumbnailDataUri = z.string().regex(new RegExp(`^${escapeRegExp(THUMBNAIL_DATA_URI_PREFIX)}`));

const exportedThumbnailSchema = z.strictObject({
  dataUri: thumbnailDataUri,
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** Only the part of a larger-than-viewport instance that was in view. */
  partial: z.boolean(),
});

export const exportedComponentSchema = z.strictObject({
  /** Stable across scans of the page: the medoid atom's id. */
  id: hash64Schema,
  name: componentNameSchema,
  nameSource: z.enum(NAME_SOURCES),
  /** The engine's naming evidence; null when the name is not the engine's. */
  nameEvidence: z
    .strictObject({
      rule: z.enum(NAME_RULES),
      strength: z.enum(NAME_STRENGTHS),
      signal: z.string().min(1),
    })
    .nullable(),
  category: z.enum(COMPONENT_CATEGORIES),
  confidence: z.strictObject({ band: z.enum(CONFIDENCE_BANDS), score: ratio }),
  instanceCount: count,
  /** The medoid's structure descriptor: `article(img, div(h3, span[price]), button)`. */
  structure: z.string().min(1),
  tag: z.string().min(1),
  role: z.string().nullable(),
  landmark: z.boolean(),
  /** The medoid's coarse style signature: `bg:fff fg:333 bd:box r:5-12 sh:1 fs:m fw:4 op:1`. */
  style: z.string().min(1),
  classTokens: z.array(z.string()),
  scopeIds: z.array(z.string()),
  /** Member atom ids, the medoid first. */
  atoms: z.array(hash64Schema).min(1),
  variants: z.array(exportedVariantSchema).min(1),
  parts: z.array(exportedPartSchema),
  edits: z.array(z.enum(COMPONENT_EDITS)),
  /**
   * Present only when the export includes thumbnails: an image of one of its
   * instances (of the first member atom that has one, medoid first), or null
   * when none was captured.
   */
  thumbnail: exportedThumbnailSchema.nullable().optional(),
});

export const inventoryExportSchema = z.strictObject({
  schema: z.literal(EXPORT_SCHEMA),
  schemaVersion: z.literal(EXPORT_SCHEMA_VERSION),
  page: z.strictObject({
    /** Origin and path only. */
    url: z.string().min(1),
    origin: z.string().min(1),
    viewport: z.strictObject({ width: count, height: count }),
  }),
  scan: z.strictObject({
    id: z.string().min(1),
    /** ISO 8601, UTC: the scan's time, never the export's, so exports are reproducible. */
    scannedAt: z.iso.datetime(),
    engineVersion: z.string().min(1),
    extractorVersion: z.string().min(1),
    settingsHash: z.string().min(1),
    elements: count,
    /** The scan stopped at the element cap; the inventory covers only the start of the page. */
    truncated: z.boolean(),
  }),
  overrides: z.strictObject({ attached: count, unmatched: count }),
  /** Whether the components carry their thumbnails. */
  thumbnails: z.boolean(),
  /** Visible components, by instance count (descending), then id. */
  components: z.array(exportedComponentSchema),
  /** Components the user marked "not a component". */
  hidden: z.array(z.strictObject({ id: hash64Schema, name: componentNameSchema })),
});

export type NameSource = (typeof NAME_SOURCES)[number];
export type ComponentEdit = (typeof COMPONENT_EDITS)[number];
export type ExportedComponent = z.infer<typeof exportedComponentSchema>;
export type ExportedThumbnail = z.infer<typeof exportedThumbnailSchema>;
export type InventoryExport = z.infer<typeof inventoryExportSchema>;
