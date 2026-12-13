import {
  COMPONENT_CATEGORIES,
  type ComponentCategory,
  type LabelledComponent,
  type PageLabels,
  type ReviewerKind,
} from '@component-atlas/schema';

/** Who signs a review or a verdict. */
export interface Reviewer {
  readonly name: string;
  readonly kind: ReviewerKind;
}

/**
 * Every edit the labelling tool makes to a page's labels. Pure: the app keeps
 * the result, the server validates it again on save. Invariants the reducer
 * keeps so a save never fails on them: a node belongs to at most one
 * component, instance lists are ascending, ids are unique kebab-case derived
 * from the name (a rename re-derives it), and any edit after review turns the
 * page back into a draft.
 */
export type LabelsAction =
  | { type: 'create'; name: string; category: ComponentCategory }
  | { type: 'rename'; id: string; name: string }
  | { type: 'setSynonyms'; id: string; synonyms: readonly string[] }
  | { type: 'setCategory'; id: string; category: ComponentCategory }
  | { type: 'delete'; id: string }
  /** Adds nodes to a component, taking them from any other component. */
  | { type: 'assign'; id: string; nodes: readonly number[] }
  /** Removes nodes from whichever component holds them. */
  | { type: 'unassign'; nodes: readonly number[] }
  | { type: 'markReviewed'; reviewer: Reviewer }
  | { type: 'setNotes'; notes: string };

export function labelsReducer(labels: PageLabels, action: LabelsAction): PageLabels {
  switch (action.type) {
    case 'markReviewed': {
      const name = action.reviewer.name.trim();
      return name === ''
        ? labels
        : { ...labels, status: 'reviewed', reviewedBy: name, reviewerKind: action.reviewer.kind };
    }
    case 'setNotes':
      return edited(labels, { notes: action.notes });
    case 'create': {
      const name = action.name.trim();
      if (name === '') return labels;
      const component: LabelledComponent = {
        id: uniqueId(name, labels.components),
        name,
        synonyms: [],
        category: action.category,
        instances: [],
      };
      // An empty component is fine while editing; `withoutEmpty` drops it before a save.
      return edited(labels, { components: [...labels.components, component] });
    }
    case 'rename': {
      const name = action.name.trim();
      if (name === '') return labels;
      return update(labels, action.id, () => ({ name, id: renamedId(labels, action.id, name) }));
    }
    case 'setSynonyms':
      return update(labels, action.id, () => ({
        synonyms: [...new Set(action.synonyms.map((s) => s.trim()).filter((s) => s !== ''))],
      }));
    case 'setCategory':
      return update(labels, action.id, () => ({ category: action.category }));
    case 'delete':
      return edited(labels, { components: labels.components.filter((c) => c.id !== action.id) });
    case 'assign': {
      if (!labels.components.some((c) => c.id === action.id)) return labels;
      const moving = new Set(action.nodes);
      return edited(labels, {
        components: labels.components.map((component) =>
          component.id === action.id
            ? { ...component, instances: ascending([...component.instances, ...moving]) }
            : { ...component, instances: component.instances.filter((node) => !moving.has(node)) },
        ),
      });
    }
    case 'unassign': {
      const removing = new Set(action.nodes);
      return edited(labels, {
        components: labels.components.map((component) => ({
          ...component,
          instances: component.instances.filter((node) => !removing.has(node)),
        })),
      });
    }
  }
}

/** The component holding `node`, if any. */
export const componentOf = (labels: PageLabels, node: number): LabelledComponent | undefined =>
  labels.components.find((component) => component.instances.includes(node));

/** What is written to disk: components without instances are dropped (the schema requires one). */
export const withoutEmpty = (labels: PageLabels): PageLabels => ({
  ...labels,
  components: labels.components.filter((component) => component.instances.length > 0),
});

/** The next category, for the cycle-category shortcut. */
export function nextCategory(category: ComponentCategory, step: 1 | -1): ComponentCategory {
  const index = COMPONENT_CATEGORIES.indexOf(category);
  const count = COMPONENT_CATEGORIES.length;
  return COMPONENT_CATEGORIES[(index + step + count) % count] ?? category;
}

/** The id a component gets when renamed to `name`: derived from it, unique among the others. */
export const renamedId = (labels: PageLabels, id: string, name: string): string =>
  uniqueId(
    name,
    labels.components.filter((c) => c.id !== id),
  );

/** `Product card!` → `product-card`, made unique with a numeric suffix. */
export function uniqueId(name: string, components: readonly LabelledComponent[]): string {
  const base =
    name
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'component';
  const taken = new Set(components.map((c) => c.id));
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

const ascending = (nodes: Iterable<number>): number[] => [...new Set(nodes)].sort((a, b) => a - b);

/** Any change to the content invalidates a review: the reviewer confirmed the old labels. */
function edited(labels: PageLabels, change: Partial<PageLabels>): PageLabels {
  const draft: PageLabels = { ...labels, ...change, status: 'draft', reviewedBy: null };
  // A draft carries no reviewer kind (the schema refuses one): the key goes, rather than holding undefined.
  delete draft.reviewerKind;
  return draft;
}

function update(
  labels: PageLabels,
  id: string,
  change: (component: LabelledComponent) => Partial<LabelledComponent>,
): PageLabels {
  if (!labels.components.some((c) => c.id === id)) return labels;
  return edited(labels, {
    components: labels.components.map((component) =>
      component.id === id ? { ...component, ...change(component) } : component,
    ),
  });
}
