import type { LabelledComponent, PageLabels, ReviewItem } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import type { QueueEntry } from '../../shared/review-queue';
import type { ReviewSession } from '../../shared/review-session';
import { entryComponents, entryNodes, nextOpen } from './review-view';

const component = (id: string, instances: number[]): LabelledComponent => ({
  id,
  name: id,
  synonyms: [],
  category: 'card',
  instances,
});

const labels = (components: LabelledComponent[]): PageLabels => ({
  labelsVersion: 1,
  snapshot: { sha256: 'a'.repeat(64), nodeCount: 100, extractorVersion: '0.1.0' },
  status: 'draft',
  reviewedBy: null,
  components,
  notes: '',
});

const item: ReviewItem = {
  id: 'item',
  page: 'page',
  kind: 'grouping',
  source: 'task 12',
  components: ['card', 'gone'],
  question: 'One component or two?',
  why: 'B-cubed.',
};

const session: ReviewSession = {
  labels: labels([component('card', [5, 1])]),
  review: {
    reviewVersion: 1,
    draft: labels([component('card', [1]), component('gone', [7, 3])]),
    draftSha256: 'b'.repeat(64),
    items: {},
    checked: [],
  },
  verdicts: [],
};

describe('the review view', () => {
  const itemEntry: QueueEntry = { kind: 'item', item };
  const cardEntry: QueueEntry = { kind: 'component', componentId: 'card' };

  it('outlines an item’s current components, the draft instances of those gone, and its selector nodes', () => {
    expect(entryComponents(itemEntry, session).map((c) => c.id)).toEqual(['card']);
    expect(entryNodes(itemEntry, session, { item: [9, 1] })).toEqual([1, 3, 5, 7, 9]);
    expect(entryNodes(cardEntry, session, { item: [9] })).toEqual([1, 5]);
  });

  it('finds the next open entry, wrapping around', () => {
    const queue = [itemEntry, cardEntry];
    expect(nextOpen(queue, session.review, 0)).toBe(1);
    const checked = { ...session.review, checked: ['card'] };
    expect(nextOpen(queue, checked, 0)).toBe(0);
    const allDone = { ...checked, items: { item: { outcome: 'kept' as const, note: '' } } };
    expect(nextOpen(queue, allDone, 0)).toBeNull();
  });
});
