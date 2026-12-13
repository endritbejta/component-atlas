import type { LabelledComponent, PageLabels } from '@component-atlas/schema';

/**
 * How a page's labels changed against a base version (usually `main`), for
 * label changes that may only add: a labelling convention widened what counts
 * as a component, so components and instances may be added, but a component
 * already labelled must keep its identity, otherwise the eval's before and
 * after would measure two different ground truths.
 */
export interface LabelDiff {
  /** Ids of components that are new. */
  readonly added: readonly string[];
  /** Components that kept everything and gained instances. */
  readonly grown: readonly { readonly id: string; readonly instances: number }[];
  readonly violations: readonly AdditiveViolation[];
}

export type AdditiveViolationKind =
  /** A base component is gone (deleted, or renamed to another id). */
  | 'removed-component'
  /** A base component's name, synonyms or category differ. */
  | 'changed-component'
  /** A base component lost an instance. */
  | 'removed-instance'
  /** A base component's notes were rewritten rather than extended. */
  | 'rewritten-notes'
  /** The page's status, reviewer, snapshot or notes changed in a way that is not an addition. */
  | 'changed-page';

export interface AdditiveViolation {
  readonly kind: AdditiveViolationKind;
  /** The component concerned; null for page-level fields. */
  readonly component: string | null;
  readonly message: string;
}

/** A page with no base labels is new: everything on it is an addition. */
export function diffLabels(base: PageLabels | null, current: PageLabels): LabelDiff {
  if (base === null) return { added: current.components.map((c) => c.id), grown: [], violations: [] };

  const violations: AdditiveViolation[] = [...pageViolations(base, current)];
  const currentById = new Map(current.components.map((component) => [component.id, component]));
  const grown: { id: string; instances: number }[] = [];
  for (const before of base.components) {
    const after = currentById.get(before.id);
    if (!after) {
      violations.push({
        kind: 'removed-component',
        component: before.id,
        message: `${before.id} (${before.name}) was removed`,
      });
      continue;
    }
    violations.push(...componentViolations(before, after));
    const gained = after.instances.length - before.instances.length;
    if (gained > 0) grown.push({ id: before.id, instances: gained });
  }
  const baseIds = new Set(base.components.map((component) => component.id));
  const added = current.components.filter((component) => !baseIds.has(component.id)).map((c) => c.id);
  return { added, grown, violations };
}

export const isAdditive = (diff: LabelDiff): boolean => diff.violations.length === 0;

function pageViolations(base: PageLabels, current: PageLabels): AdditiveViolation[] {
  const changed: string[] = [];
  if (base.status !== current.status) changed.push(`status ${base.status} → ${current.status}`);
  if (base.reviewedBy !== current.reviewedBy) changed.push('reviewedBy');
  if (base.reviewerKind !== current.reviewerKind) changed.push('reviewerKind');
  if (JSON.stringify(base.snapshot) !== JSON.stringify(current.snapshot)) changed.push('snapshot');
  // Page notes may gain a paragraph saying what was added; what a reviewer already read stays.
  if (!current.notes.startsWith(base.notes)) changed.push('notes (rewritten, not extended)');
  return changed.map((field) => ({ kind: 'changed-page', component: null, message: `page ${field}` }));
}

function componentViolations(before: LabelledComponent, after: LabelledComponent): AdditiveViolation[] {
  const violations: AdditiveViolation[] = [];
  const identity = (c: LabelledComponent) => JSON.stringify([c.name, c.synonyms, c.category]);
  if (identity(before) !== identity(after)) {
    violations.push({
      kind: 'changed-component',
      component: before.id,
      message: `${before.id}: name, synonyms or category changed`,
    });
  }
  const kept = new Set(after.instances);
  const lost = before.instances.filter((node) => !kept.has(node));
  if (lost.length > 0) {
    violations.push({
      kind: 'removed-instance',
      component: before.id,
      message: `${before.id} lost instance${lost.length === 1 ? '' : 's'} ${lost.join(', ')}`,
    });
  }
  // Notes may say why instances were added; the reviewer's selector must survive.
  if (!(after.notes ?? '').startsWith(before.notes ?? '')) {
    violations.push({
      kind: 'rewritten-notes',
      component: before.id,
      message: `${before.id}: notes were rewritten, not extended`,
    });
  }
  return violations;
}
