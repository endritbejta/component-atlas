import { z } from 'zod';
import { componentNameSchema, hash64Schema } from './analysis';
import { REVIEWER_KINDS, pageLabelsSchema, type ReviewerKind } from './labels';

/**
 * The review of the draft labels (task 20): what a reviewer is asked to
 * check, what they decided, and their verdicts on the names of High-confidence
 * components no label matches. Three files, each versioned on its own:
 *
 * - `fixtures/review-items.json`: the suspected label errors and "check
 *   first" questions earlier tasks logged, as checkable items. The review
 *   guide's item list is rendered from it.
 * - `fixtures/pages/<slug>/review.json`: one page's review progress, and the
 *   draft the review started from, so its effect on the eval can be reported.
 * - `fixtures/pages/<slug>/name-verdicts.json`: the reviewer's verdict on each
 *   unmatched High component's name, keyed to the engine's component.
 *
 * None of them is ever written except by a reviewer's action in `pnpm label`.
 */

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'kebab-case slug');
/** Same format as a labelled component's id. */
const componentId = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'kebab-case id');
const nodeId = z.number().int().nonnegative();
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const text = z.string().trim().min(1);

export const REVIEW_ITEMS_VERSION = 1;

/**
 * What an item asks the reviewer to settle. The order is the queue's order
 * among items of equal measured impact: label granularity and grouping move
 * B-cubed most, names move only the name rate, scope questions least.
 */
export const REVIEW_ITEM_KINDS = [
  /** Which node of a wrapper chain or row carries the label (`li` vs `a`). */
  'granularity',
  /** Whether instances form one component or several (a split or a merge). */
  'grouping',
  /** Something the draft may have missed, or labelled that the convention leaves out. */
  'coverage',
  /** Which names the label should accept. */
  'name',
  /** A draft note or a left-out region to confirm. */
  'scope',
] as const;

export const reviewItemSchema = z.object({
  /** Unique across the file; a decision in review.json points at it. */
  id: slug,
  page: slug,
  kind: z.enum(REVIEW_ITEM_KINDS),
  /** Who logged it: `task 12`, `task 11 guide`. */
  source: text,
  /** Labelled components the item is about, by their draft id; outlined in the review. */
  components: z.array(componentId),
  /**
   * Nodes the item is about that no label holds, as a `pnpm atlas select`
   * selector: read from the DOM, never from the engine.
   */
  selector: text.optional(),
  /** The question, as the reviewer reads it. */
  question: text,
  /** Why it matters for the eval or the corpus. */
  why: text,
  /**
   * The B-cubed points (precision or recall) of its page a task measured the
   * item to account for: 0.4 is forty points of precision. Items with a
   * measured impact come first in the queue, largest first.
   */
  impact: z.number().min(0).max(1).optional(),
});

export const reviewItemsFileSchema = z
  .object({
    reviewItemsVersion: z.literal(REVIEW_ITEMS_VERSION),
    items: z.array(reviewItemSchema),
  })
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    file.items.forEach((item, index) => {
      if (seen.has(item.id)) {
        ctx.addIssue({ code: 'custom', path: ['items', index, 'id'], message: `duplicate item ${item.id}` });
      }
      seen.add(item.id);
    });
  });

export const PAGE_REVIEW_VERSION = 1;

/** `kept`: the draft was right. `changed`: the reviewer edited the labels for it. */
export const ITEM_OUTCOMES = ['kept', 'changed'] as const;

export const itemDecisionSchema = z.object({
  outcome: z.enum(ITEM_OUTCOMES),
  /** Why, in the reviewer's words; empty when they gave none. */
  note: z.string(),
});

export const pageReviewSchema = z.object({
  reviewVersion: z.literal(PAGE_REVIEW_VERSION),
  /**
   * The labels as they were when the review started: what the review is
   * measured against. Frozen; only a new review replaces it.
   */
  draft: pageLabelsSchema,
  /** sha256 of the draft labels file's bytes, to tie the draft to the baseline's entry. */
  draftSha256: sha256,
  /** Decisions on this page's review items, by item id. */
  items: z.record(slug, itemDecisionSchema),
  /** Components the reviewer confirmed, by their current id, ascending. */
  checked: z.array(componentId),
});

export const NAME_VERDICTS_VERSION = 1;

/**
 * A reviewer's call on one High component's name:
 * `accepted` — a real component, and the engine's name is one they accept;
 * `renamed` — a real component, but the name is wrong (`name` holds the right one);
 * `not-component` — not a component at all.
 */
export const NAME_VERDICT_KINDS = ['accepted', 'renamed', 'not-component'] as const;

/** Which engine component a verdict is about: enough to tell when the engine has moved on. */
export const judgedComponentSchema = z.object({
  /** The component's stable id (its medoid atom). */
  id: hash64Schema,
  /** The engine that reported it; a newer engine keeps the verdict only if the component is unchanged. */
  engineVersion: text,
  /** The name the reviewer judged. */
  name: componentNameSchema,
  /** Its instances when judged, ascending: a component that gained or lost instances is another one. */
  instances: z.array(nodeId).min(1),
});

export const nameVerdictSchema = z
  .object({
    component: judgedComponentSchema,
    verdict: z.enum(NAME_VERDICT_KINDS),
    /** The right name, for `renamed` only. */
    name: text.nullable(),
    /** The label component the reviewer added for it, if they did. */
    addedAs: componentId.nullable(),
    reviewedBy: text,
    /** Absent means `human`, as for the labels' `reviewerKind`. */
    reviewerKind: z.enum(REVIEWER_KINDS).optional(),
    /** Why, in the reviewer's words: what a later reviewer re-checking the verdict reads first. */
    note: text.optional(),
  })
  .superRefine((verdict, ctx) => {
    if ((verdict.verdict === 'renamed') !== (verdict.name !== null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['name'],
        message: 'name is set exactly when verdict is renamed',
      });
    }
    if (verdict.verdict === 'not-component' && verdict.addedAs !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['addedAs'],
        message: 'a non-component is not added to the labels',
      });
    }
  });

export const nameVerdictsFileSchema = z
  .object({
    verdictsVersion: z.literal(NAME_VERDICTS_VERSION),
    verdicts: z.array(nameVerdictSchema),
  })
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    file.verdicts.forEach((verdict, index) => {
      if (seen.has(verdict.component.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['verdicts', index, 'component', 'id'],
          message: `two verdicts on component ${verdict.component.id}`,
        });
      }
      seen.add(verdict.component.id);
    });
  });

export type ReviewItemKind = (typeof REVIEW_ITEM_KINDS)[number];
export type ReviewItem = z.infer<typeof reviewItemSchema>;
export type ReviewItemsFile = z.infer<typeof reviewItemsFileSchema>;
export type ItemOutcome = (typeof ITEM_OUTCOMES)[number];
export type ItemDecision = z.infer<typeof itemDecisionSchema>;
export type PageReview = z.infer<typeof pageReviewSchema>;
export type NameVerdictKind = (typeof NAME_VERDICT_KINDS)[number];
export type JudgedComponent = z.infer<typeof judgedComponentSchema>;
export type NameVerdict = z.infer<typeof nameVerdictSchema>;
export type NameVerdictsFile = z.infer<typeof nameVerdictsFileSchema>;

/** Who gave the verdict. Verdicts from before `reviewerKind` were given by people. */
export const verdictReviewerKind = (verdict: NameVerdict): ReviewerKind => verdict.reviewerKind ?? 'human';
