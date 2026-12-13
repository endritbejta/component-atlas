import type { PageLabels } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { humanReviewer, reviewedByLine, signedByPerson } from './reviewer';

const labels = (change: Partial<PageLabels>): PageLabels => ({
  labelsVersion: 1,
  snapshot: { sha256: 'a'.repeat(64), nodeCount: 100, extractorVersion: '0.1.0' },
  status: 'reviewed',
  reviewedBy: 'Ada',
  components: [],
  notes: '',
  ...change,
});

describe('reviewer', () => {
  it('signs the app as a person, with the name trimmed', () => {
    expect(humanReviewer('  Ada ')).toEqual({ name: 'Ada', kind: 'human' });
  });

  it('says an AI pass is one, and leaves a person or an older review unmarked', () => {
    expect(reviewedByLine(labels({ reviewedBy: 'Claude (AI pass)', reviewerKind: 'ai' }))).toBe(
      'reviewed by Claude (AI pass) (AI review)',
    );
    expect(reviewedByLine(labels({ reviewerKind: 'human' }))).toBe('reviewed by Ada');
    expect(reviewedByLine(labels({}))).toBe('reviewed by Ada');
  });

  it('leaves a draft and an AI pass open for a person to sign, but not a person’s review', () => {
    expect(signedByPerson(labels({ status: 'draft', reviewedBy: null }))).toBe(false);
    expect(signedByPerson(labels({ reviewedBy: 'Claude (AI pass)', reviewerKind: 'ai' }))).toBe(false);
    expect(signedByPerson(labels({ reviewerKind: 'human' }))).toBe(true);
    // A review from before reviewer kinds existed was a person's.
    expect(signedByPerson(labels({}))).toBe(true);
  });
});
