import { pageLabelsSchema, type PageLabels } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import {
  componentOf,
  labelsReducer,
  nextCategory,
  uniqueId,
  withoutEmpty,
  type LabelsAction,
} from './labels-reducer';

const empty: PageLabels = {
  labelsVersion: 1,
  snapshot: { sha256: 'a'.repeat(64), nodeCount: 100, extractorVersion: '0.1.0' },
  status: 'draft',
  reviewedBy: null,
  components: [],
  notes: '',
};

const apply = (...actions: LabelsAction[]): PageLabels => actions.reduce(labelsReducer, empty);

describe('the labels reducer', () => {
  it('creates components with unique kebab-case ids from their names', () => {
    const labels = apply(
      { type: 'create', name: 'ProductCard', category: 'card' },
      { type: 'create', name: 'Product card', category: 'card' },
    );
    expect(labels.components.map((c) => c.id)).toEqual(['product-card', 'product-card-2']);
  });

  it('moves a node to the component it is assigned to, keeping instances ascending', () => {
    const labels = apply(
      { type: 'create', name: 'Card', category: 'card' },
      { type: 'create', name: 'Button', category: 'control' },
      { type: 'assign', id: 'card', nodes: [30, 10, 20] },
      { type: 'assign', id: 'button', nodes: [20, 40] },
    );
    expect(labels.components).toMatchObject([
      { id: 'card', instances: [10, 30] },
      { id: 'button', instances: [20, 40] },
    ]);
    expect(componentOf(labels, 20)?.id).toBe('button');
  });

  it('unassigns nodes from whichever component holds them', () => {
    const labels = apply(
      { type: 'create', name: 'Card', category: 'card' },
      { type: 'assign', id: 'card', nodes: [1, 2, 3] },
      { type: 'unassign', nodes: [2, 99] },
    );
    expect(labels.components[0]?.instances).toEqual([1, 3]);
  });

  it('renames, recategorises, sets synonyms and deletes', () => {
    const labels = apply(
      { type: 'create', name: 'Card', category: 'card' },
      { type: 'rename', id: 'card', name: '  ProductCard ' },
      { type: 'setCategory', id: 'product-card', category: 'list-item' },
      { type: 'setSynonyms', id: 'product-card', synonyms: ['Tile', ' ', 'Tile', 'Pod'] },
    );
    // The id follows the name, so labels files read well.
    expect(labels.components[0]).toMatchObject({
      id: 'product-card',
      name: 'ProductCard',
      category: 'list-item',
      synonyms: ['Tile', 'Pod'],
    });
    expect(labelsReducer(labels, { type: 'delete', id: 'product-card' }).components).toEqual([]);
  });

  it('keeps a renamed id unique, and keeps it when the name maps to the same id', () => {
    const labels = apply(
      { type: 'create', name: 'Card', category: 'card' },
      { type: 'create', name: 'Tile', category: 'card' },
      { type: 'rename', id: 'tile', name: 'card' },
      { type: 'rename', id: 'card', name: 'CARD' },
    );
    expect(labels.components.map((c) => c.id)).toEqual(['card', 'card-2']);
  });

  it('ignores blank names and unknown components', () => {
    expect(apply({ type: 'create', name: '  ', category: 'card' })).toBe(empty);
    expect(labelsReducer(empty, { type: 'assign', id: 'nope', nodes: [1] })).toBe(empty);
  });

  it('marks a page reviewed, and any later edit makes it a draft again', () => {
    const reviewed = apply({ type: 'markReviewed', reviewer: { name: 'Endrit', kind: 'human' } });
    expect(reviewed).toMatchObject({ status: 'reviewed', reviewedBy: 'Endrit', reviewerKind: 'human' });
    const edited = labelsReducer(reviewed, { type: 'setNotes', notes: 'x' });
    expect(edited).toMatchObject({ status: 'draft', reviewedBy: null });
    expect(edited).not.toHaveProperty('reviewerKind');
  });

  it('records an AI pass as such, and a later human review replaces it', () => {
    const ai = apply({ type: 'markReviewed', reviewer: { name: 'Claude (AI pass)', kind: 'ai' } });
    expect(ai).toMatchObject({ reviewedBy: 'Claude (AI pass)', reviewerKind: 'ai' });
    const human = labelsReducer(ai, { type: 'markReviewed', reviewer: { name: 'Endrit', kind: 'human' } });
    expect(human).toMatchObject({ status: 'reviewed', reviewedBy: 'Endrit', reviewerKind: 'human' });
    expect(apply({ type: 'markReviewed', reviewer: { name: ' ', kind: 'ai' } })).toBe(empty);
  });

  it('saves only components with instances, so every save passes the schema', () => {
    const labels = apply(
      { type: 'create', name: 'Card', category: 'card' },
      { type: 'create', name: 'Unused', category: 'other' },
      { type: 'assign', id: 'card', nodes: [5] },
    );
    const saved = withoutEmpty(labels);
    expect(saved.components.map((c) => c.id)).toEqual(['card']);
    expect(pageLabelsSchema.safeParse(saved).success).toBe(true);
  });

  it('cycles categories both ways', () => {
    expect(nextCategory('layout', -1)).toBe('other');
    expect(nextCategory('other', 1)).toBe('layout');
    expect(uniqueId('!!!', [])).toBe('component');
  });
});
