import type { NameVerdict, PageReview } from '@component-atlas/schema';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_PAGES_DIR, SNAPSHOT_FILE } from './fixtures';
import { readLabels } from './labels';
import {
  NAME_VERDICTS_FILE,
  REVIEW_FILE,
  readNameVerdicts,
  readPageReview,
  readReviewItems,
  writeNameVerdicts,
  writePageReview,
} from './review-files';

/** Scratch copies of one committed page: the real fixtures are never written. */
describe('review files', () => {
  let dir: string;
  let review: PageReview;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-review-files-'));
    const source = path.join(DEFAULT_PAGES_DIR, 'news-hn');
    await fs.copyFile(path.join(source, SNAPSHOT_FILE), path.join(dir, SNAPSHOT_FILE));
    const stored = await readLabels(source);
    if (stored === null) throw new Error('news-hn has no labels');
    review = { reviewVersion: 1, draft: stored.labels, draftSha256: 'b'.repeat(64), items: {}, checked: [] };
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const verdict = (id: string): NameVerdict => ({
    component: { id, engineVersion: '0.8.0', name: 'Row', instances: [1] },
    verdict: 'accepted',
    name: null,
    addedAs: null,
    reviewedBy: 'Reviewer',
  });

  it('reads nothing on a page not reviewed yet', async () => {
    expect(await readPageReview(dir)).toBeNull();
    expect(await readNameVerdicts(dir)).toEqual([]);
  });

  it('writes and reads back a review', async () => {
    await writePageReview(dir, review);
    expect(await readPageReview(dir)).toEqual(review);
  });

  it('refuses a review whose draft was made on another snapshot', async () => {
    const other = {
      ...review,
      draft: { ...review.draft, snapshot: { ...review.draft.snapshot, sha256: 'c'.repeat(64) } },
    };
    await expect(writePageReview(dir, other)).rejects.toThrow(/another snapshot/);
    await fs.writeFile(path.join(dir, REVIEW_FILE), JSON.stringify(other));
    await expect(readPageReview(dir)).rejects.toThrow(/another snapshot/);
  });

  it('writes verdicts sorted by component and validates them first', async () => {
    await writeNameVerdicts(dir, [verdict('bbbbbbbbbbbbbbbb'), verdict('aaaaaaaaaaaaaaaa')]);
    expect((await readNameVerdicts(dir)).map((v) => v.component.id)).toEqual([
      'aaaaaaaaaaaaaaaa',
      'bbbbbbbbbbbbbbbb',
    ]);
    await expect(writeNameVerdicts(dir, [verdict('a'), verdict('a')])).rejects.toThrow(
      /review_invalid|name-verdicts/,
    );
  });

  it('reports malformed files as invalid', async () => {
    await fs.writeFile(path.join(dir, NAME_VERDICTS_FILE), '{');
    await expect(readNameVerdicts(dir)).rejects.toThrow(/not valid JSON/);
  });

  it('needs the review items file', async () => {
    await expect(readReviewItems(path.join(dir, 'missing.json'))).rejects.toThrow(/is missing/);
  });
});
