import { describe, expect, it } from 'vitest';
import {
  evalCorpusSchema,
  pageLabelsSchema,
  reviewerKindOf,
  type LabelledComponent,
  type PageLabels,
} from './labels';

const component = (overrides: Partial<LabelledComponent> = {}): LabelledComponent => ({
  id: 'product-card',
  name: 'ProductCard',
  synonyms: ['ProductTile'],
  category: 'card',
  instances: [10, 20, 30],
  ...overrides,
});

const labels = (overrides: Partial<PageLabels> = {}): PageLabels => ({
  labelsVersion: 1,
  snapshot: { sha256: 'a'.repeat(64), nodeCount: 100, extractorVersion: '0.1.0' },
  status: 'draft',
  reviewedBy: null,
  components: [component()],
  notes: '',
  ...overrides,
});

const issues = (value: unknown): string[] => {
  const result = pageLabelsSchema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe('page labels', () => {
  it('accepts a draft and a reviewed file', () => {
    expect(issues(labels())).toEqual([]);
    expect(issues(labels({ status: 'reviewed', reviewedBy: 'Endrit' }))).toEqual([]);
  });

  it('accepts a page with no components: everything on it is "not a component"', () => {
    expect(issues(labels({ components: [] }))).toEqual([]);
  });

  it('ties reviewedBy to the status', () => {
    expect(issues(labels({ status: 'reviewed', reviewedBy: null }))).toEqual([
      'reviewedBy is set exactly when status is reviewed',
    ]);
    expect(issues(labels({ status: 'draft', reviewedBy: 'Endrit' }))).toEqual([
      'reviewedBy is set exactly when status is reviewed',
    ]);
  });

  it('records whether a person or an AI pass reviewed the page', () => {
    expect(
      issues(labels({ status: 'reviewed', reviewedBy: 'Claude (AI pass)', reviewerKind: 'ai' })),
    ).toEqual([]);
    expect(issues(labels({ reviewerKind: 'human' }))).toEqual(['a draft has no reviewer kind']);
    expect(
      issues({ ...labels({ status: 'reviewed', reviewedBy: 'Bot' }), reviewerKind: 'robot' }),
    ).toHaveLength(1);
  });

  it('reads a reviewed file without a reviewer kind as a human review, and a draft as none', () => {
    expect(reviewerKindOf(labels({ status: 'reviewed', reviewedBy: 'Endrit' }))).toBe('human');
    expect(reviewerKindOf(labels({ status: 'reviewed', reviewedBy: 'Claude', reviewerKind: 'ai' }))).toBe(
      'ai',
    );
    expect(reviewerKindOf(labels())).toBeNull();
  });

  it('rejects a node that is an instance of two components', () => {
    const twice = labels({
      components: [component(), component({ id: 'buy-button', name: 'BuyButton', instances: [20] })],
    });
    expect(issues(twice)).toEqual(['node 20 is already an instance of product-card']);
  });

  it('rejects duplicate component ids', () => {
    const duplicate = labels({ components: [component(), component({ instances: [40] })] });
    expect(issues(duplicate)).toEqual(['duplicate id product-card']);
  });

  it('wants instances ascending and unique, so files diff cleanly', () => {
    expect(issues(labels({ components: [component({ instances: [30, 10] })] }))).toEqual([
      'instances are ascending and unique',
    ]);
    expect(issues(labels({ components: [component({ instances: [10, 10] })] }))).toEqual([
      'instances are ascending and unique',
    ]);
  });

  it('rejects node indices past the end of the snapshot', () => {
    expect(issues(labels({ components: [component({ instances: [10, 100] })] }))).toEqual([
      "node 100 is outside the snapshot's 100 nodes",
    ]);
  });

  it('rejects malformed fields', () => {
    expect(issues(labels({ components: [component({ id: 'Product Card' })] }))).toEqual(['kebab-case id']);
    expect(issues(labels({ components: [component({ instances: [] })] }))).toHaveLength(1);
    expect(issues(labels({ components: [component({ name: '  ' })] }))).toHaveLength(1);
    expect(issues({ ...labels(), category: 'widget' })).toEqual([]); // unknown top-level keys are stripped
    expect(issues(labels({ components: [{ ...component(), category: 'widget' as 'card' }] }))).toHaveLength(
      1,
    );
    expect(issues({ ...labels(), labelsVersion: 2 })).toHaveLength(1);
    expect(issues({ ...labels(), snapshot: { ...labels().snapshot, sha256: 'abc' } })).toHaveLength(1);
  });
});

describe('eval corpus manifest', () => {
  it('lists each page once with its split', () => {
    const page = { slug: 'shop-books-toscrape', category: 'ecommerce', split: 'tuning' } as const;
    expect(evalCorpusSchema.safeParse({ pages: [page] }).success).toBe(true);
    const twice = evalCorpusSchema.safeParse({ pages: [page, { ...page, split: 'held-out' }] });
    expect(twice.success).toBe(false);
    expect(evalCorpusSchema.safeParse({ pages: [{ ...page, split: 'train' }] }).success).toBe(false);
  });
});
