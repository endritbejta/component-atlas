import type { LabelledComponent, NameVerdict, PageLabels } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { reviewReducer, type ReviewAction, type ReviewSession } from './review-session';

const component = (id: string, name: string, instances: number[]): LabelledComponent => ({
  id,
  name,
  synonyms: [],
  category: 'card',
  instances,
});

const labels: PageLabels = {
  labelsVersion: 1,
  snapshot: { sha256: 'a'.repeat(64), nodeCount: 100, extractorVersion: '0.1.0' },
  status: 'draft',
  reviewedBy: null,
  components: [component('card', 'Card', [1, 2, 3]), component('tile', 'Tile', [4])],
  notes: '',
};

const start: ReviewSession = {
  labels,
  review: { reviewVersion: 1, draft: labels, draftSha256: 'b'.repeat(64), items: {}, checked: [] },
  verdicts: [],
};

const apply = (...actions: ReviewAction[]): ReviewSession => actions.reduce(reviewReducer, start);

const verdict: NameVerdict = {
  component: { id: 'aaaaaaaaaaaaaaaa', engineVersion: '0.8.0', name: 'Hero', instances: [9] },
  verdict: 'accepted',
  name: null,
  addedAs: null,
  reviewedBy: 'Reviewer',
};

describe('the review session', () => {
  it('keeps a confirmation with a component through a rename and drops it on delete', () => {
    const renamed = apply(
      { type: 'check', componentId: 'card' },
      { type: 'check', componentId: 'tile' },
      { type: 'label', action: { type: 'rename', id: 'card', name: 'ProductCard' } },
    );
    expect(renamed.review.checked).toEqual(['product-card', 'tile']);
    const deleted = reviewReducer(renamed, { type: 'label', action: { type: 'delete', id: 'tile' } });
    expect(deleted.review.checked).toEqual(['product-card']);
  });

  it('decides and reopens items', () => {
    const decided = apply({ type: 'decideItem', itemId: 'x', outcome: 'changed', note: '  split it ' });
    expect(decided.review.items).toEqual({ x: { outcome: 'changed', note: 'split it' } });
    expect(reviewReducer(decided, { type: 'reopenItem', itemId: 'x' }).review.items).toEqual({});
    expect(reviewReducer(start, { type: 'reopenItem', itemId: 'x' })).toBe(start);
  });

  it('merges one component into another', () => {
    const merged = apply({ type: 'merge', from: 'tile', into: 'card' });
    expect(merged.labels.components).toEqual([component('card', 'Card', [1, 2, 3, 4])]);
    expect(apply({ type: 'merge', from: 'tile', into: 'tile' })).toBe(start);
  });

  it('splits picked instances into a new component of the same category', () => {
    const split = apply({ type: 'split', from: 'card', nodes: [2, 3, 99], name: 'Wide card' });
    expect(split.labels.components).toEqual([
      component('card', 'Card', [1]),
      component('tile', 'Tile', [4]),
      component('wide-card', 'Wide card', [2, 3]),
    ]);
    expect(apply({ type: 'split', from: 'card', nodes: [99], name: 'X' })).toBe(start);
  });

  it('edits move a reviewed page back to draft', () => {
    const reviewed = apply({ type: 'markReviewed', reviewer: { name: 'Reviewer', kind: 'human' } });
    expect(reviewed.labels).toMatchObject({ status: 'reviewed', reviewedBy: 'Reviewer' });
    const edited = reviewReducer(reviewed, { type: 'label', action: { type: 'delete', id: 'tile' } });
    expect(edited.labels.status).toBe('draft');
  });

  it('refuses name verdicts until the labels are reviewed', () => {
    expect(apply({ type: 'verdict', verdict })).toBe(start);
    const judged = apply(
      { type: 'markReviewed', reviewer: { name: 'Reviewer', kind: 'human' } },
      { type: 'verdict', verdict },
    );
    expect(judged.verdicts).toEqual([verdict]);
    const changed = reviewReducer(judged, {
      type: 'verdict',
      verdict: { ...verdict, verdict: 'not-component' },
    });
    expect(changed.verdicts.map((v) => v.verdict)).toEqual(['not-component']);
    expect(
      reviewReducer(changed, { type: 'clearVerdict', componentId: verdict.component.id }).verdicts,
    ).toEqual([]);
  });

  it('adds a component for a verdict in one step, keeping the page reviewed', () => {
    const reviewed = apply({ type: 'markReviewed', reviewer: { name: 'Reviewer', kind: 'human' } });
    const withHero: PageLabels = {
      ...reviewed.labels,
      components: [...reviewed.labels.components, component('hero', 'Hero', [9])],
    };
    const added = reviewReducer(reviewed, {
      type: 'addFromVerdict',
      labels: withHero,
      verdict: { ...verdict, addedAs: 'hero' },
    });
    expect(added.labels.status).toBe('reviewed');
    expect(added.labels.components.map((c) => c.id)).toContain('hero');
    expect(added.verdicts[0]?.addedAs).toBe('hero');
    expect(reviewReducer(start, { type: 'addFromVerdict', labels: withHero, verdict })).toBe(start);
  });
});
