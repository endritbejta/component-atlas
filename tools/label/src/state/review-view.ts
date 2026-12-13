import type { LabelledComponent, PageReview } from '@component-atlas/schema';
import { isDone, type QueueEntry } from '../../shared/review-queue';
import type { ReviewSession } from '../../shared/review-session';

/**
 * Which labelled components a queue entry is about, as they are now: the
 * component itself, or the components an item names that still exist (a
 * reviewer may have renamed or deleted one since).
 */
export function entryComponents(entry: QueueEntry, session: ReviewSession): LabelledComponent[] {
  const ids = entry.kind === 'component' ? [entry.componentId] : entry.item.components;
  return ids.flatMap((id) => session.labels.components.filter((component) => component.id === id));
}

/**
 * The nodes an entry outlines: its components' instances, then, for an item,
 * the draft instances of components it names that are gone, and the nodes its
 * selector picks. Ascending and unique.
 */
export function entryNodes(
  entry: QueueEntry,
  session: ReviewSession,
  itemNodes: Readonly<Record<string, readonly number[]>>,
): number[] {
  const nodes = entryComponents(entry, session).flatMap((component) => component.instances);
  if (entry.kind === 'item') {
    const current = new Set(session.labels.components.map((component) => component.id));
    for (const component of session.review.draft.components) {
      if (entry.item.components.includes(component.id) && !current.has(component.id)) {
        nodes.push(...component.instances);
      }
    }
    nodes.push(...(itemNodes[entry.item.id] ?? []));
  }
  return [...new Set(nodes)].sort((a, b) => a - b);
}

/** The next entry still to do after `from`, wrapping around; null when every entry is done. */
export function nextOpen(queue: readonly QueueEntry[], review: PageReview, from: number): number | null {
  for (let step = 1; step <= queue.length; step += 1) {
    const index = (from + step) % queue.length;
    const entry = queue[index];
    if (entry && !isDone(entry, review)) return index;
  }
  return null;
}
