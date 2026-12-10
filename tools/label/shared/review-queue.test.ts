import type { LabelledComponent, PageLabels, PageReview, ReviewItem } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import {
  entryKey,
  minutesLeft,
  orderItems,
  pageProgress,
  pageQueue,
  pageStage,
  suggestedOrder,
  type PageStanding,
} from './review-queue';

const item = (id: string, overrides: Partial<ReviewItem> = {}): ReviewItem => ({
  id,
  page: 'page',
  kind: 'scope',
  source: 'task 12',
  components: [],
  question: 'Q?',
  why: 'Why.',
  ...overrides,
});

const component = (id: string, count: number): LabelledComponent => ({
  id,
  name: id,
  synonyms: [],
  category: 'card',
  instances: Array.from({ length: count }, (_, i) => i + id.length * 100),
});

const labels: PageLabels = {
  labelsVersion: 1,
  snapshot: { sha256: 'a'.repeat(64), nodeCount: 1000, extractorVersion: '0.1.0' },
  status: 'draft',
  reviewedBy: null,
  components: [component('nav', 1), component('card', 5), component('new', 0)],
  notes: '',
};

describe('the review queue', () => {
  it('orders items by measured impact, then by kind, then as listed', () => {
    const items = [
      item('scope-a'),
      item('grouping-b', { kind: 'grouping' }),
      item('small', { impact: 0.05 }),
      item('big', { impact: 0.4, kind: 'name' }),
      item('scope-c'),
    ];
    expect(orderItems(items).map((i) => i.id)).toEqual(['big', 'small', 'grouping-b', 'scope-a', 'scope-c']);
  });

  it('lists items, then components by instance count, empty new ones last', () => {
    expect(pageQueue([item('x')], labels).map(entryKey)).toEqual([
      'item:x',
      'component:card',
      'component:nav',
      'component:new',
    ]);
  });

  it('counts progress from the review', () => {
    const review: PageReview = {
      reviewVersion: 1,
      draft: labels,
      draftSha256: 'b'.repeat(64),
      items: { x: { outcome: 'kept', note: '' } },
      checked: ['card'],
    };
    expect(pageProgress([item('x'), item('y')], labels, review)).toEqual({
      items: { done: 1, total: 2 },
      components: { done: 1, total: 3 },
    });
    expect(pageProgress([item('x')], labels, null).items).toEqual({ done: 0, total: 1 });
  });
});

describe('the overview order', () => {
  const page = (slug: string, overrides: Partial<PageStanding> = {}) => ({
    slug,
    status: 'draft' as const,
    started: false,
    items: { done: 0, total: 0 },
    components: { done: 0, total: 10 },
    names: null,
    ...overrides,
  });

  it('puts started pages first, then the ones with most items, reviewed pages last', () => {
    const pages = [
      page('done', { status: 'reviewed', names: { done: 2, total: 2 } }),
      page('names', { status: 'reviewed', names: { done: 0, total: 2 } }),
      page('small', { components: { done: 0, total: 4 } }),
      page('many-items', { items: { done: 0, total: 5 } }),
      page('started', { started: true }),
    ];
    expect(suggestedOrder(pages).map((p) => p.slug)).toEqual([
      'started',
      'many-items',
      'small',
      'names',
      'done',
    ]);
    expect(pageStage(pages[1] ?? page('x'))).toBe('names');
  });

  it('estimates the minutes left from the planning figures', () => {
    expect(
      minutesLeft(
        page('p', {
          status: 'reviewed',
          items: { done: 1, total: 3 },
          components: { done: 0, total: 4 },
          names: { done: 0, total: 10 },
        }),
      ),
    ).toBeCloseTo(2 * 1.5 + 4 * 0.5 + 10 * 0.3);
  });
});
