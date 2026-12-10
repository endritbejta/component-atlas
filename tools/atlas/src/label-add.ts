import type { ComponentCategory, LabelledComponent, PageLabels, Snapshot } from '@component-atlas/schema';
import { AtlasError } from './errors';
import { checkLabels, type LabelProblem } from './label-check';
import { parseLabels } from './labels';

/** A new component, or more instances for one already labelled. */
export type AdditionTarget =
  | {
      readonly kind: 'new';
      readonly id: string;
      readonly name: string;
      readonly synonyms: readonly string[];
      readonly category: ComponentCategory;
    }
  | { readonly kind: 'extend'; readonly id: string };

export interface LabelAddition {
  readonly target: AdditionTarget;
  /** Matched node ids, from a selector or pinned by id. */
  readonly nodes: readonly number[];
  /** How the nodes were found (the selector, or `nodes 12, 40`), recorded in the notes for the reviewer. */
  readonly source: string;
  /** Why these nodes, beyond the source; appended to the notes. */
  readonly notes?: string | undefined;
  /**
   * Who added it, which starts a new component's notes: `Draft:` for a tool
   * session's draft (the default), `Review:` for a reviewer in `pnpm label`.
   */
  readonly origin?: 'draft' | 'review' | undefined;
  /**
   * Drop matches already labelled as another component. A broad selector
   * (`button`) can then pick up the buttons a draft left out without
   * claiming the ones it already gave a component.
   */
  readonly unlabelledOnly: boolean;
}

export interface AdditionResult {
  readonly labels: PageLabels;
  /** The nodes actually added, ascending. */
  readonly added: readonly number[];
}

/**
 * Adds instances to a page's labels without touching anything already there,
 * and refuses, without a partial result, anything `check-labels` would flag
 * on the new nodes: so a label written this way is valid the moment it exists.
 * @throws AtlasError `label_rejected` when nothing is left to add, an id clashes,
 *   a node is another component's, or a new node has a mechanical problem
 */
export function addToLabels(snapshot: Snapshot, labels: PageLabels, addition: LabelAddition): AdditionResult {
  const { target } = addition;
  if (target.kind === 'extend' && !labels.components.some((component) => component.id === target.id)) {
    throw new AtlasError('label_rejected', `no component ${target.id} to extend`);
  }
  const owner = ownerByNode(labels.components);
  const fresh = [...new Set(addition.nodes)]
    .filter((node) => !(addition.unlabelledOnly && owner.has(node)))
    .filter((node) => !(target.kind === 'extend' && owner.get(node) === target.id))
    .sort((a, b) => a - b);
  if (fresh.length === 0) throw new AtlasError('label_rejected', `nothing to add from ${addition.source}`);
  const taken = fresh.filter((node) => owner.has(node));
  if (taken.length > 0) {
    const list = taken.map((node) => `${node} (${owner.get(node) ?? '?'})`).join(', ');
    throw new AtlasError(
      'label_rejected',
      `already labelled: ${list}; pass --unlabelled-only to skip them, or narrow the selector`,
    );
  }

  const components =
    target.kind === 'new'
      ? [...labels.components, newComponent(labels, target, fresh, addition)]
      : labels.components.map((component) =>
          component.id === target.id ? extended(component, fresh, addition) : component,
        );

  const next = parseLabels({ ...labels, components }, `labels + ${addition.source}`);
  const problems = newProblems(snapshot, labels, next);
  if (problems.length > 0) {
    throw new AtlasError('label_rejected', problems.map((problem) => problem.message).join('; '));
  }
  return { labels: next, added: fresh };
}

/**
 * What `check-labels` flags in `after` that it did not flag in `before`: the
 * problems an edit introduced. Compared as sets rather than filtered by node:
 * a new wrapper makes its already labelled same-box child the problem node,
 * and a problem the page already had is not this edit's.
 */
export function newProblems(snapshot: Snapshot, before: PageLabels, after: PageLabels): LabelProblem[] {
  const known = new Set(checkLabels(snapshot, before).map(problemKey));
  return checkLabels(snapshot, after).filter((problem) => !known.has(problemKey(problem)));
}

function newComponent(
  labels: PageLabels,
  target: Extract<AdditionTarget, { kind: 'new' }>,
  instances: readonly number[],
  addition: LabelAddition,
): LabelledComponent {
  if (labels.components.some((component) => component.id === target.id)) {
    throw new AtlasError('label_rejected', `${target.id} exists; use --extend ${target.id} to add instances`);
  }
  return {
    id: target.id,
    name: target.name,
    synonyms: [...target.synonyms],
    category: target.category,
    instances: [...instances],
    notes: `${addition.origin === 'review' ? 'Review' : 'Draft'}: ${notesFor(addition)}`,
  };
}

/** Appends to the notes rather than rewriting them: the reviewer's original selector stays first. */
function extended(
  component: LabelledComponent,
  instances: readonly number[],
  addition: LabelAddition,
): LabelledComponent {
  const merged = [...new Set([...component.instances, ...instances])].sort((a, b) => a - b);
  const before = component.notes ?? '';
  return {
    ...component,
    instances: merged,
    notes: `${before}${before ? ' ' : ''}Added: ${notesFor(addition)}`,
  };
}

const problemKey = ({ kind, node, message }: LabelProblem): string => `${kind}:${node}:${message}`;

const notesFor = ({ source, notes }: LabelAddition): string => (notes ? `${source}. ${notes}` : source);

function ownerByNode(components: readonly LabelledComponent[]): Map<number, string> {
  const owner = new Map<number, string>();
  for (const component of components) for (const node of component.instances) owner.set(node, component.id);
  return owner;
}
