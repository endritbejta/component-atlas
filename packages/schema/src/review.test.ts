import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import type { PageLabels } from './labels';
import {
  nameVerdictsFileSchema,
  pageReviewSchema,
  reviewItemsFileSchema,
  verdictReviewerKind,
  type NameVerdict,
  type ReviewItem,
} from './review';

const issues = (schema: z.ZodType, value: unknown): string[] => {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

const item = (overrides: Partial<ReviewItem> = {}): ReviewItem => ({
  id: 'news-npr-cookie-banner',
  page: 'news-npr',
  kind: 'coverage',
  source: 'task 12',
  components: [],
  selector: 'div.otFlat',
  question: 'Is the cookie banner a component?',
  why: 'Coverage of the page.',
  impact: 0.1,
  ...overrides,
});

const verdict = (overrides: Partial<NameVerdict> = {}): NameVerdict => ({
  component: { id: 'aaaaaaaaaaaaaaaa', engineVersion: '0.8.0', name: 'ProductCard', instances: [1, 2] },
  verdict: 'accepted',
  name: null,
  addedAs: null,
  reviewedBy: 'Reviewer',
  ...overrides,
});

const draft: PageLabels = {
  labelsVersion: 1,
  snapshot: { sha256: 'a'.repeat(64), nodeCount: 100, extractorVersion: '0.1.0' },
  status: 'draft',
  reviewedBy: null,
  components: [],
  notes: '',
};

describe('review items', () => {
  it('accepts a file of items and rejects duplicate ids', () => {
    expect(issues(reviewItemsFileSchema, { reviewItemsVersion: 1, items: [item()] })).toEqual([]);
    expect(issues(reviewItemsFileSchema, { reviewItemsVersion: 1, items: [item(), item()] })).toEqual([
      'duplicate item news-npr-cookie-banner',
    ]);
  });

  it('keeps impact a share of the page', () => {
    expect(
      issues(reviewItemsFileSchema, { reviewItemsVersion: 1, items: [item({ impact: 4 })] }),
    ).toHaveLength(1);
  });
});

describe('page review', () => {
  it('accepts a fresh and a decided review', () => {
    const base = { reviewVersion: 1, draft, draftSha256: 'b'.repeat(64), items: {}, checked: [] };
    expect(issues(pageReviewSchema, base)).toEqual([]);
    expect(
      issues(pageReviewSchema, {
        ...base,
        items: { 'news-npr-cookie-banner': { outcome: 'kept', note: '' } },
        checked: ['nav'],
      }),
    ).toEqual([]);
  });

  it('rejects an outcome it does not know', () => {
    const value = {
      reviewVersion: 1,
      draft,
      draftSha256: 'b'.repeat(64),
      items: { x: { outcome: 'maybe', note: '' } },
      checked: [],
    };
    expect(issues(pageReviewSchema, value)).toHaveLength(1);
  });
});

describe('name verdicts', () => {
  const file = (verdicts: NameVerdict[]) => ({ verdictsVersion: 1, verdicts });

  it('accepts each kind of verdict', () => {
    expect(
      issues(
        nameVerdictsFileSchema,
        file([
          verdict(),
          verdict({
            component: { id: 'bbbbbbbbbbbbbbbb', engineVersion: '0.8.0', name: 'Tile', instances: [3] },
            verdict: 'renamed',
            name: 'ProductTile',
            addedAs: 'product-tile',
          }),
          verdict({
            component: { id: 'cccccccccccccccc', engineVersion: '0.8.0', name: 'Box', instances: [4] },
            verdict: 'not-component',
          }),
        ]),
      ),
    ).toEqual([]);
  });

  it('ties the right name to a renamed verdict', () => {
    expect(issues(nameVerdictsFileSchema, file([verdict({ verdict: 'renamed' })]))).toEqual([
      'name is set exactly when verdict is renamed',
    ]);
    expect(issues(nameVerdictsFileSchema, file([verdict({ name: 'Other' })]))).toEqual([
      'name is set exactly when verdict is renamed',
    ]);
  });

  it('never adds a non-component to the labels', () => {
    expect(
      issues(nameVerdictsFileSchema, file([verdict({ verdict: 'not-component', addedAs: 'box' })])),
    ).toEqual(['a non-component is not added to the labels']);
  });

  it('records who judged and why, and reads a verdict without a kind as a human one', () => {
    const ai = verdict({ reviewerKind: 'ai', note: 'A layout wrapper around the cards.' });
    expect(issues(nameVerdictsFileSchema, file([ai]))).toEqual([]);
    expect(verdictReviewerKind(ai)).toBe('ai');
    expect(verdictReviewerKind(verdict())).toBe('human');
    expect(issues(nameVerdictsFileSchema, file([verdict({ note: ' ' })]))).toHaveLength(1);
  });

  it('keeps one verdict per component', () => {
    expect(issues(nameVerdictsFileSchema, file([verdict(), verdict()]))).toEqual([
      'two verdicts on component aaaaaaaaaaaaaaaa',
    ]);
  });
});
