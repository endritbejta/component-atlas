import type { LabelledComponent, NameVerdict, PageLabels } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import type { ClusterMatching } from './metrics/matching';
import type { PredictedCluster } from './prediction';
import {
  hasChanges,
  hasReviewedData,
  labelChanges,
  nameReviewStats,
  poolNameReview,
  resolveVerdict,
  unmatchedHigh,
} from './review';

const A = 'aaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbb';
const C = 'cccccccccccccccc';

const cluster = (
  id: string,
  name: string,
  members: number[],
  confidence: 'high' | 'low' = 'high',
): PredictedCluster => ({
  id,
  label: name,
  name,
  members,
  confidence,
});

const verdict = (overrides: Partial<NameVerdict> = {}): NameVerdict => ({
  component: { id: A, engineVersion: '0.8.0', name: 'ProductCard', instances: [1, 2] },
  verdict: 'accepted',
  name: null,
  addedAs: null,
  reviewedBy: 'Reviewer',
  ...overrides,
});

describe('resolveVerdict', () => {
  const card = cluster(A, 'ProductCard', [2, 1]);

  it('applies an accepted verdict while the component and its name are unchanged', () => {
    expect(resolveVerdict(verdict(), card)).toBe('accepted');
  });

  it('is stale once the id or the instances differ', () => {
    expect(resolveVerdict(verdict(), cluster(B, 'ProductCard', [1, 2]))).toBe('stale');
    expect(resolveVerdict(verdict(), cluster(A, 'ProductCard', [1, 2, 3]))).toBe('stale');
  });

  it('is stale when a newer engine gives a name nobody judged', () => {
    expect(resolveVerdict(verdict(), cluster(A, 'Tile', [1, 2]))).toBe('stale');
  });

  it('rejects a non-component whatever it is called', () => {
    expect(resolveVerdict(verdict({ verdict: 'not-component' }), cluster(A, 'Tile', [1, 2]))).toBe(
      'rejected',
    );
  });

  it('rejects the judged name of a renamed verdict and accepts the name the reviewer gave', () => {
    const renamed = verdict({ verdict: 'renamed', name: 'ProductTile' });
    expect(resolveVerdict(renamed, card)).toBe('rejected');
    expect(resolveVerdict(renamed, cluster(A, 'productTile', [1, 2]))).toBe('accepted');
    expect(resolveVerdict(renamed, cluster(A, 'Teaser', [1, 2]))).toBe('stale');
  });
});

describe('nameReviewStats', () => {
  const predicted = [
    cluster(A, 'ProductCard', [1, 2]),
    cluster(B, 'Button', [3, 4]),
    cluster(C, 'Thing', [5, 6]),
    cluster('dddddddddddddddd', 'Low', [7, 8], 'low'),
  ];
  const matching: ClusterMatching = {
    matches: [{ truth: 'button', predicted: B, overlap: 2, jaccard: 1 }],
    unmatchedTruth: [],
    unmatchedPredicted: [A, C, 'dddddddddddddddd'],
  };
  const accepted = new Map([['button', { name: 'Button', synonyms: [] }]]);

  it('counts every High component of a draft page as unreviewed, never as a failure', () => {
    expect(
      nameReviewStats({ reviewed: false, predicted, matching, accepted, verdicts: [verdict()] }),
    ).toEqual({
      high: 3,
      accepted: 0,
      rejected: 0,
      unreviewed: 3,
      stale: 0,
    });
  });

  it('judges matched components by the labels and unmatched ones by their verdict', () => {
    expect(nameReviewStats({ reviewed: true, predicted, matching, accepted, verdicts: [verdict()] })).toEqual(
      {
        high: 3,
        accepted: 2,
        rejected: 0,
        unreviewed: 1,
        stale: 0,
      },
    );
  });

  it('counts a stale verdict as unreviewed', () => {
    const stale = verdict({ component: { id: C, engineVersion: '0.7.0', name: 'Thing', instances: [5] } });
    expect(
      nameReviewStats({ reviewed: true, predicted, matching, accepted, verdicts: [stale] }),
    ).toMatchObject({
      unreviewed: 2,
      stale: 1,
    });
  });

  it('is null when no prediction carries a band', () => {
    const unbanded = predicted.map(({ id, label, members }) => ({ id, label, members }));
    expect(
      nameReviewStats({ reviewed: true, predicted: unbanded, matching, accepted, verdicts: [] }),
    ).toBeNull();
  });

  it('lists the unmatched High components', () => {
    expect(unmatchedHigh(predicted, matching).map((c) => c.id)).toEqual([A, C]);
  });

  it('pools pages and skips unmeasured ones', () => {
    const one = { high: 2, accepted: 1, rejected: 1, unreviewed: 0, stale: 0 };
    expect(poolNameReview([one, null, one])).toEqual({
      high: 4,
      accepted: 2,
      rejected: 2,
      unreviewed: 0,
      stale: 0,
    });
    expect(poolNameReview([null])).toBeNull();
  });
});

describe('hasReviewedData', () => {
  it('is false for draft pages without verdicts, so the report stays as it was', () => {
    expect(hasReviewedData([{ status: 'draft', verdicts: [] }])).toBe(false);
    expect(hasReviewedData([{ status: 'reviewed', verdicts: [] }])).toBe(true);
    expect(hasReviewedData([{ status: 'draft', verdicts: [verdict()] }])).toBe(true);
  });
});

describe('labelChanges', () => {
  const component = (id: string, instances: number[], name = 'Card'): LabelledComponent => ({
    id,
    name,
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

  it('finds nothing in an untouched page', () => {
    const page = labels([component('card', [1, 2])]);
    expect(hasChanges(labelChanges(page, page))).toBe(false);
  });

  it('counts added, removed and moved instances', () => {
    const draft = labels([component('card', [1, 2, 3]), component('nav', [9])]);
    const reviewed = labels([component('card', [1, 2, 4]), component('footer', [20])]);
    expect(labelChanges(draft, reviewed)).toEqual({
      added: 1,
      removed: 1,
      renamed: 0,
      instancesAdded: 1,
      instancesRemoved: 2,
    });
  });

  it('pairs a rename by its instances, though its id changed', () => {
    const draft = labels([component('card', [1, 2])]);
    const reviewed = labels([component('product-card', [1, 2], 'ProductCard')]);
    expect(labelChanges(draft, reviewed)).toEqual({
      added: 0,
      removed: 0,
      renamed: 1,
      instancesAdded: 0,
      instancesRemoved: 0,
    });
  });
});
