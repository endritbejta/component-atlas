import { COMPONENT_CATEGORIES, ITEM_OUTCOMES, REVIEWER_KINDS } from '@component-atlas/schema';
import { z } from 'zod';

/**
 * A review written down before it is applied: what a reviewer decided on one
 * page, as the edits the review app's keys would make, each with its reason.
 * `pnpm label:apply` replays it through the labelling server, so a scripted
 * review passes the same validation and leaves the same files as one done by
 * hand. Kept in `fixtures/review-plans/<slug>.json`: the record of what the
 * reviewer decided and why, readable by a later reviewer.
 */

export const REVIEW_PLAN_VERSION = 1;

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'kebab-case slug');
const componentId = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'kebab-case id');
const text = z.string().trim().min(1);
const nodes = z.array(z.number().int().nonnegative()).min(1);
/** Every change to the draft says why: the report and the labels' notes carry it. */
const reason = text;

/**
 * Where the nodes of an addition come from. A selector is resolved by the
 * server against the frozen snapshot (`pnpm atlas select` syntax); other
 * edits take node ids, as the app's clicks do.
 */
const nodeSource = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('nodes'), nodes }),
  z.object({ kind: z.literal('selector'), selector: text }),
]);

/** One label edit, in the order it is applied. `component` names a component by its id at that point. */
export const labelEditSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('rename'), component: componentId, name: text, reason }),
  z.object({ op: z.literal('synonyms'), component: componentId, synonyms: z.array(text), reason }),
  z.object({
    op: z.literal('category'),
    component: componentId,
    category: z.enum(COMPONENT_CATEGORIES),
    reason,
  }),
  /** Moves every instance of `component` into `into` and drops it. */
  z.object({ op: z.literal('merge'), component: componentId, into: componentId, reason }),
  /** Moves `nodes` out of `component` into a new component called `name`. */
  z.object({ op: z.literal('split'), component: componentId, nodes, name: text, reason }),
  /** A component the draft missed, through `add-component`'s rules. */
  z.object({
    op: z.literal('add'),
    id: componentId,
    name: text,
    synonyms: z.array(text),
    category: z.enum(COMPONENT_CATEGORIES),
    source: nodeSource,
    reason,
  }),
  /** Instances a component missed, through `add-component`'s rules. */
  z.object({ op: z.literal('extend'), component: componentId, source: nodeSource, reason }),
  /** Takes nodes out of whichever component holds them. */
  z.object({ op: z.literal('remove'), nodes, reason }),
  z.object({ op: z.literal('delete'), component: componentId, reason }),
]);

/** A verdict on one unmatched High component, named by the engine's id and the name the reviewer judged. */
export const verdictPlanSchema = z
  .object({
    component: z.string().regex(/^[0-9a-f]{16}$/, 'engine component id'),
    /** The engine's name as the reviewer saw it; a mismatch means the plan is about another run. */
    engineName: text,
    verdict: z.enum(['accepted', 'renamed', 'not-component']),
    /** The right name, for `renamed` only. */
    name: text.optional(),
    /**
     * Add it to the labels with its instances, as the app's `L` does, under
     * the verdict's name (the right name, or the engine's). The category and
     * synonyms are the reviewer's, never the engine's.
     */
    add: z.object({ category: z.enum(COMPONENT_CATEGORIES), synonyms: z.array(text) }).optional(),
    note: text.optional(),
  })
  .superRefine((verdict, ctx) => {
    if ((verdict.verdict === 'renamed') !== (verdict.name !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['name'],
        message: 'name is given exactly for a renamed verdict',
      });
    }
    if (verdict.verdict !== 'accepted' && verdict.note === undefined) {
      ctx.addIssue({ code: 'custom', path: ['note'], message: 'a rejected name needs a note saying why' });
    }
    if (verdict.verdict === 'not-component' && verdict.add !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['add'], message: 'a non-component is not added' });
    }
  });

export const reviewPlanSchema = z.object({
  reviewPlanVersion: z.literal(REVIEW_PLAN_VERSION),
  page: slug,
  reviewer: z.object({ name: text, kind: z.enum(REVIEWER_KINDS) }),
  labels: z.object({
    /** A decision on every review item of the page, by item id. */
    items: z.record(slug, z.object({ outcome: z.enum(ITEM_OUTCOMES), note: text })),
    edits: z.array(labelEditSchema),
  }),
  /** Added once the labels are reviewed: the name step lists the engine's components only then. */
  names: z
    .object({
      engineVersion: text,
      verdicts: z.array(verdictPlanSchema),
    })
    .optional(),
});

export type LabelEdit = z.infer<typeof labelEditSchema>;
export type VerdictPlan = z.infer<typeof verdictPlanSchema>;
export type ReviewPlan = z.infer<typeof reviewPlanSchema>;
