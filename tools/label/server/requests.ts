import {
  COMPONENT_CATEGORIES,
  nameVerdictSchema,
  pageLabelsSchema,
  pageReviewSchema,
} from '@component-atlas/schema';
import { z } from 'zod';
import type { AddComponentBody, ReviewSaveBody } from '../shared/protocol';

/**
 * Request bodies, validated before anything reads them: the app is this
 * package's own, but the API writes files, so its input is checked like any
 * file the CLI reads. Each schema is tied to its protocol type, so the two
 * cannot drift apart.
 */

const componentId = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'kebab-case id');

export const reviewSaveBodySchema = z.object({
  labels: pageLabelsSchema,
  review: pageReviewSchema,
  verdicts: z.array(nameVerdictSchema),
}) satisfies z.ZodType<ReviewSaveBody>;

export const addComponentBodySchema = z.object({
  labels: pageLabelsSchema,
  target: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('new'),
      id: componentId,
      name: z.string().trim().min(1),
      synonyms: z.array(z.string().trim().min(1)),
      category: z.enum(COMPONENT_CATEGORIES),
    }),
    z.object({ kind: z.literal('extend'), id: componentId }),
  ]),
  source: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('nodes'), nodes: z.array(z.number().int().nonnegative()).min(1) }),
    z.object({ kind: z.literal('selector'), selector: z.string().trim().min(1) }),
  ]),
  notes: z.string(),
}) satisfies z.ZodType<AddComponentBody>;

export class BadRequestError extends Error {
  override readonly name = 'BadRequestError';
}

/** @throws BadRequestError listing each problem with its path */
export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new BadRequestError(
      parsed.error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join('; '),
    );
  }
  return parsed.data;
}
