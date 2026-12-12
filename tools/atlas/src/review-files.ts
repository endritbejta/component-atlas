import {
  NAME_VERDICTS_VERSION,
  nameVerdictsFileSchema,
  pageReviewSchema,
  reviewItemsFileSchema,
  type NameVerdict,
  type PageReview,
  type ReviewItem,
} from '@component-atlas/schema';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { z } from 'zod';
import { AtlasError } from './errors';
import { REPO_ROOT } from './fixtures';
import { formatJson, snapshotSha256 } from './labels';

/**
 * The review's files (formats in `packages/schema/src/review.ts`). Like the
 * labels, every read validates and every write validates first, so a review
 * file on disk is always one the eval and the labelling tool can use.
 */

/** One page's review progress and the draft it started from, beside its labels. */
export const REVIEW_FILE = 'review.json';
/** The reviewer's verdicts on unmatched High components' names, beside the labels. */
export const NAME_VERDICTS_FILE = 'name-verdicts.json';
/** The suspected label errors and "check first" questions, for every page. */
export const DEFAULT_REVIEW_ITEMS_FILE = path.join(REPO_ROOT, 'fixtures/review-items.json');

/**
 * @throws AtlasError `review_invalid` when the file is malformed or its draft was made on another snapshot
 */
export async function readPageReview(dir: string): Promise<PageReview | null> {
  const file = path.join(dir, REVIEW_FILE);
  const review = await readValidated(file, pageReviewSchema);
  if (review !== null) await assertSameSnapshot(dir, file, review);
  return review;
}

/** @throws AtlasError `review_invalid` when the review does not validate or fit the page */
export async function writePageReview(dir: string, review: PageReview): Promise<void> {
  const file = path.join(dir, REVIEW_FILE);
  const valid = validate(review, pageReviewSchema, file);
  await assertSameSnapshot(dir, file, valid);
  await fs.writeFile(file, formatJson(valid));
}

/** The page's verdicts; empty when it has none yet. */
export async function readNameVerdicts(dir: string): Promise<NameVerdict[]> {
  const stored = await readValidated(path.join(dir, NAME_VERDICTS_FILE), nameVerdictsFileSchema);
  return stored?.verdicts ?? [];
}

/** Writes the verdicts, sorted by component id so the file diffs cleanly. */
export async function writeNameVerdicts(dir: string, verdicts: readonly NameVerdict[]): Promise<void> {
  const file = path.join(dir, NAME_VERDICTS_FILE);
  const sorted = [...verdicts].sort((a, b) => (a.component.id < b.component.id ? -1 : 1));
  const valid = validate(
    { verdictsVersion: NAME_VERDICTS_VERSION, verdicts: sorted },
    nameVerdictsFileSchema,
    file,
  );
  await fs.writeFile(file, formatJson(valid));
}

/** @throws AtlasError `review_invalid` when the file is missing or malformed: the review queue needs it */
export async function readReviewItems(file: string = DEFAULT_REVIEW_ITEMS_FILE): Promise<ReviewItem[]> {
  const stored = await readValidated(file, reviewItemsFileSchema);
  if (stored === null) throw new AtlasError('review_invalid', `${relative(file)} is missing`);
  return stored.items;
}

/** Null when the file does not exist; anything else unreadable or invalid throws. */
async function readValidated<T>(file: string, schema: z.ZodType<T>): Promise<T | null> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw new AtlasError('fixture_unreadable', `Cannot read ${relative(file)}`, { cause: error });
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new AtlasError('review_invalid', `${relative(file)} is not valid JSON`, { cause: error });
  }
  return validate(json, schema, file);
}

function validate<T>(value: unknown, schema: z.ZodType<T>, file: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new AtlasError('review_invalid', `${relative(file)}: ${issues}`);
  }
  return parsed.data;
}

/** A draft made on another snapshot would point the review's comparison at the wrong nodes. */
async function assertSameSnapshot(dir: string, file: string, review: PageReview): Promise<void> {
  if (review.draft.snapshot.sha256 !== (await snapshotSha256(dir))) {
    throw new AtlasError('review_invalid', `${relative(file)}: its draft was made on another snapshot`);
  }
}

const relative = (file: string): string => path.relative(process.cwd(), file) || file;
