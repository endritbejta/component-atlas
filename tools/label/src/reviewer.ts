import { reviewerKindOf, type PageLabels } from '@component-atlas/schema';
import type { Reviewer } from '../shared/labels-reducer';

/**
 * The app signs as a person: whoever types a name here is at the keyboard. An
 * AI pass goes through `pnpm label:apply`, which signs with its own kind.
 */
export const humanReviewer = (name: string): Reviewer => ({ name: name.trim(), kind: 'human' });

/** Whether a person has signed the labels; an AI pass leaves them open to a human review. */
export const signedByPerson = (labels: PageLabels): boolean => reviewerKindOf(labels) === 'human';

/** The status line of a reviewed page; an AI pass says so, so nobody takes it for a person's review. */
export function reviewedByLine(labels: PageLabels): string {
  const by = `reviewed by ${labels.reviewedBy ?? ''}`;
  return reviewerKindOf(labels) === 'ai' ? `${by} (AI review)` : by;
}
