import { z } from 'zod';
import { componentNameSchema, hash64Schema } from './analysis';

/**
 * User corrections to the engine's inventory (plan FR-09, §7 `user_overrides`).
 * They are a separate layer, applied on top of an analysis and never seen by
 * the engine, so the same log re-applies to every rescan of the page.
 *
 * A component's id is its medoid atom's id, and atom ids derive from their
 * grouping key (shape hash + style signature), so on an unchanged page the id
 * alone re-attaches an override. A ref also keeps the evidence to re-attach it
 * by similarity when the engine's grouping moved: the member atoms, and the
 * structural fingerprint (shape hashes, root, class tokens) for when a style
 * change gave every atom a new id.
 */
export const componentRefSchema = z.object({
  /** The component's id when the override was made. */
  id: hash64Schema,
  /** Its member atom ids then, sorted. */
  atoms: z.array(hash64Schema).min(1),
  /** The distinct shape hashes of those atoms, sorted: structure without style. */
  shapes: z.array(hash64Schema).min(1),
  tag: z.string().min(1),
  role: z.string().nullable(),
  /** Normalised class tokens every member shared, sorted. */
  classTokens: z.array(z.string()),
  /** Its name then, so an override that no longer attaches can still say what it was about. */
  name: componentNameSchema,
});

export const OVERRIDE_KINDS = ['rename', 'hide', 'merge', 'split'] as const;

export const overrideSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('rename'), target: componentRefSchema, name: componentNameSchema }),
  /** "Not a component": kept out of the inventory and its exports, listed under hidden. */
  z.object({ kind: z.literal('hide'), target: componentRefSchema }),
  /** `source` joins `target`, which keeps its id, name, category and confidence. */
  z.object({ kind: z.literal('merge'), target: componentRefSchema, source: componentRefSchema }),
  /**
   * Member atoms (one atom, or every atom of a variant) leave `target` as a
   * component of their own, called `name` (made unique when it is taken).
   */
  z.object({
    kind: z.literal('split'),
    target: componentRefSchema,
    atoms: z.array(hash64Schema).min(1),
    name: componentNameSchema,
  }),
]);

/**
 * Why an override did not attach to the current analysis. It is reported,
 * never dropped, so the user can see and remove it.
 */
export const UNMATCHED_REASONS = [
  /** No component is, or is similar enough to, the one the override was made on. */
  'target_missing',
  /** The merge's second component is missing. */
  'source_missing',
  /** None of the atoms to split off is in the component any more. */
  'atoms_missing',
  /** The split would take the component's medoid or every atom it has. */
  'split_invalid',
  /** Another component already has the new name. */
  'name_taken',
] as const;

export type ComponentRef = z.infer<typeof componentRefSchema>;
export type Override = z.infer<typeof overrideSchema>;
export type OverrideKind = (typeof OVERRIDE_KINDS)[number];
export type UnmatchedReason = (typeof UNMATCHED_REASONS)[number];
