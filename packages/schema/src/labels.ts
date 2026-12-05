import { z } from 'zod';

/**
 * Ground truth for one corpus page: `fixtures/pages/<slug>/labels.json`.
 * Labels sit beside the frozen snapshot, never inside it, and point into it by
 * node index; that is stable only because snapshots are never re-captured in
 * place, so every file records which snapshot it was made against.
 *
 * Every node no component lists is "not a component". A label names what a
 * person sees on the page (screenshot and DOM), never what the engine found:
 * otherwise the evaluation would measure the engine against itself.
 */

/** Version of the format below. Bump it on any change an old reader would misread. */
export const LABELS_VERSION = 1;

/**
 * Coarse kinds a labeller picks from. They group the evaluation and, later,
 * check the engine's own categories (plan §6.9); they are not the names.
 */
export const COMPONENT_CATEGORIES = [
  /** Page regions: header, footer, sidebar, section shells. */
  'layout',
  /** Nav items, menus, breadcrumbs, pagination, tabs. */
  'navigation',
  /** A self-contained block of content: product, article or feature card. */
  'card',
  /** A row in a list, table or feed. */
  'list-item',
  /** Buttons, link buttons, toggles, chips the user acts on. */
  'control',
  /** Form fields, search boxes, selects and their wrappers. */
  'form',
  /** Image tiles, avatars, logos, icons. */
  'media',
  /** Badges, tags, ratings, status pills. */
  'indicator',
  /** Callouts, code blocks, definition entries, headings with anchors. */
  'content',
  'other',
] as const;

/** `draft` until a person has checked every component in the labelling tool. */
export const LABEL_STATUSES = ['draft', 'reviewed'] as const;

const nodeId = z.number().int().nonnegative();
/** Lower-case kebab-case, unique within the page: `product-card`. */
const componentId = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'kebab-case id');
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

export const labelledComponentSchema = z.object({
  id: componentId,
  /** The name a person would give it: `ProductCard`. */
  name: z.string().trim().min(1),
  /** Other names that count as correct when the engine names components: `ProductTile`. */
  synonyms: z.array(z.string().trim().min(1)),
  category: z.enum(COMPONENT_CATEGORIES),
  /** Root node of each instance, ascending; a node belongs to at most one component. */
  instances: z.array(nodeId).min(1),
  /** Why these nodes, or how they were found, for the reviewer. */
  notes: z.string().optional(),
});

/** Which frozen snapshot the node indices point into. */
export const labelledSnapshotSchema = z.object({
  /** sha256 of `snapshot.json.gz`, so labels on a re-captured page fail loudly instead of pointing at the wrong nodes. */
  sha256,
  nodeCount: z.number().int().positive(),
  extractorVersion: z.string().min(1),
});

export const pageLabelsSchema = z
  .object({
    labelsVersion: z.literal(LABELS_VERSION),
    snapshot: labelledSnapshotSchema,
    status: z.enum(LABEL_STATUSES),
    /** Who confirmed the labels; null while they are a draft. */
    reviewedBy: z.string().trim().min(1).nullable(),
    components: z.array(labelledComponentSchema),
    notes: z.string(),
  })
  .superRefine((labels, ctx) => {
    if ((labels.status === 'reviewed') !== (labels.reviewedBy !== null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['reviewedBy'],
        message: 'reviewedBy is set exactly when status is reviewed',
      });
    }
    const ids = new Set<string>();
    const owner = new Map<number, string>();
    labels.components.forEach((component, index) => {
      if (ids.has(component.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['components', index, 'id'],
          message: `duplicate id ${component.id}`,
        });
      }
      ids.add(component.id);
      component.instances.forEach((node, at) => {
        const previous = component.instances[at - 1];
        if (previous !== undefined && previous >= node) {
          ctx.addIssue({
            code: 'custom',
            path: ['components', index, 'instances', at],
            message: 'instances are ascending and unique',
          });
        }
        const other = owner.get(node);
        if (other !== undefined && other !== component.id) {
          ctx.addIssue({
            code: 'custom',
            path: ['components', index, 'instances', at],
            message: `node ${node} is already an instance of ${other}`,
          });
        }
        owner.set(node, component.id);
      });
      const outOfRange = component.instances.find((node) => node >= labels.snapshot.nodeCount);
      if (outOfRange !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['components', index, 'instances'],
          message: `node ${outOfRange} is outside the snapshot's ${labels.snapshot.nodeCount} nodes`,
        });
      }
    });
  });

/**
 * Whether a page's labels may be used to tune thresholds; held-out pages expose
 * overfitting. `fresh-held-out` pages were labelled after the original held-out
 * set had been looked at many times, so they are reported apart from it and
 * looked at only a few times, each look logged (docs/labelling.md).
 */
export const EVAL_SPLITS = ['tuning', 'held-out', 'fresh-held-out'] as const;

/**
 * `fixtures/eval-corpus.json`: the labelled pages and their split. Pages
 * without an entry are not evaluated, labelled or not.
 */
export const evalCorpusSchema = z
  .object({
    pages: z.array(
      z.object({
        slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
        /** Same vocabulary as `fixtures/corpus.txt`: ecommerce, saas, docs, news, dashboard. */
        category: z.string().min(1),
        split: z.enum(EVAL_SPLITS),
      }),
    ),
  })
  .superRefine((corpus, ctx) => {
    const seen = new Set<string>();
    corpus.pages.forEach((page, index) => {
      if (seen.has(page.slug)) {
        ctx.addIssue({
          code: 'custom',
          path: ['pages', index, 'slug'],
          message: `duplicate page ${page.slug}`,
        });
      }
      seen.add(page.slug);
    });
  });

export type ComponentCategory = (typeof COMPONENT_CATEGORIES)[number];
export type LabelStatus = (typeof LABEL_STATUSES)[number];
export type LabelledComponent = z.infer<typeof labelledComponentSchema>;
export type LabelledSnapshot = z.infer<typeof labelledSnapshotSchema>;
export type PageLabels = z.infer<typeof pageLabelsSchema>;
export type EvalSplit = (typeof EVAL_SPLITS)[number];
export type EvalCorpus = z.infer<typeof evalCorpusSchema>;
export type EvalCorpusPage = EvalCorpus['pages'][number];
