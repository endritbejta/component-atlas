/**
 * The review queue: what a reviewer checks on a page, in order of impact, and
 * how far they are. Pure and shared, so the server's overview and the app's
 * queue count progress the same way.
 */
import {
  REVIEW_ITEM_KINDS,
  type LabelledComponent,
  type PageLabels,
  type PageReview,
  type ReviewItem,
} from '@component-atlas/schema';

export type QueueEntry =
  | { readonly kind: 'item'; readonly item: ReviewItem }
  | { readonly kind: 'component'; readonly componentId: string };

export interface Progress {
  readonly done: number;
  readonly total: number;
}

/**
 * Items by impact: measured ones first, largest first; then by kind
 * (grouping and granularity move B-cubed most, scope least); then as listed.
 */
export function orderItems(items: readonly ReviewItem[]): ReviewItem[] {
  const rank = (item: ReviewItem) => REVIEW_ITEM_KINDS.indexOf(item.kind);
  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        (b.item.impact ?? -1) - (a.item.impact ?? -1) || rank(a.item) - rank(b.item) || a.index - b.index,
    )
    .map(({ item }) => item);
}

/**
 * Components by instance count, largest first: B-cubed weighs a component by
 * its instances, so a mistake in a big one costs most. Ties keep file order.
 */
export const orderComponents = (components: readonly LabelledComponent[]): LabelledComponent[] =>
  components
    .map((component, index) => ({ component, index }))
    .sort((a, b) => b.component.instances.length - a.component.instances.length || a.index - b.index)
    .map(({ component }) => component);

/**
 * A page's queue: its suspected-error items, then each of its components. A
 * component the reviewer just added empty is listed too, so they can fill it.
 */
export function pageQueue(items: readonly ReviewItem[], labels: PageLabels): QueueEntry[] {
  return [
    ...orderItems(items).map((item): QueueEntry => ({ kind: 'item', item })),
    ...orderComponents(labels.components).map((component): QueueEntry => ({
      kind: 'component',
      componentId: component.id,
    })),
  ];
}

export const entryKey = (entry: QueueEntry): string =>
  entry.kind === 'item' ? `item:${entry.item.id}` : `component:${entry.componentId}`;

export function isDone(entry: QueueEntry, review: PageReview | null): boolean {
  if (review === null) return false;
  return entry.kind === 'item'
    ? review.items[entry.item.id] !== undefined
    : review.checked.includes(entry.componentId);
}

export interface PageProgress {
  readonly items: Progress;
  readonly components: Progress;
}

export function pageProgress(
  items: readonly ReviewItem[],
  labels: PageLabels,
  review: PageReview | null,
): PageProgress {
  const queue = pageQueue(items, labels);
  const count = (kind: QueueEntry['kind']): Progress => {
    const entries = queue.filter((entry) => entry.kind === kind);
    return { done: entries.filter((entry) => isDone(entry, review)).length, total: entries.length };
  };
  return { items: count('item'), components: count('component') };
}

export const isComplete = (progress: Progress): boolean => progress.done >= progress.total;

/** Sums progress counts, for the overall bar. */
export const addProgress = (a: Progress, b: Progress): Progress => ({
  done: a.done + b.done,
  total: a.total + b.total,
});

/** Where a page stands in the review, in the order the overview lists them. */
export type PageStage = 'in-progress' | 'not-started' | 'names' | 'done';

export interface PageStanding {
  readonly status: 'draft' | 'reviewed' | null;
  readonly started: boolean;
  readonly items: Progress;
  readonly components: Progress;
  readonly names: Progress | null;
}

export function pageStage(page: PageStanding): PageStage {
  if (page.status !== 'reviewed') return page.started ? 'in-progress' : 'not-started';
  return page.names !== null && !isComplete(page.names) ? 'names' : 'done';
}

const STAGE_ORDER: readonly PageStage[] = ['in-progress', 'not-started', 'names', 'done'];

/**
 * The suggested order: finish what is started; then the pages with the most
 * suspected label errors, which move the scores most; among equals the
 * smaller page first. Reviewed pages follow, those with names left first.
 */
export function suggestedOrder<P extends PageStanding & { readonly slug: string }>(pages: readonly P[]): P[] {
  return [...pages].sort(
    (a, b) =>
      STAGE_ORDER.indexOf(pageStage(a)) - STAGE_ORDER.indexOf(pageStage(b)) ||
      b.items.total - a.items.total ||
      a.components.total - b.components.total ||
      (a.slug < b.slug ? -1 : 1),
  );
}

/**
 * Planning figures for the time a review takes, in minutes: reading an item
 * and settling it; checking a component's outlines and name; giving a name
 * verdict. They are estimates, not measurements; docs/label-review-guide.md
 * says how they were chosen.
 */
export const MINUTES = { item: 1.5, component: 0.5, verdict: 0.3 } as const;

/** Minutes left on a page by the planning figures; name verdicts count once they are known. */
export const minutesLeft = (page: PageStanding): number =>
  (page.items.total - page.items.done) * MINUTES.item +
  (page.components.total - page.components.done) * MINUTES.component +
  (page.names ? (page.names.total - page.names.done) * MINUTES.verdict : 0);
