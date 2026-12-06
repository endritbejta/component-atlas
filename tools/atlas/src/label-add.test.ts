import type { NodeRecord, PageLabels, Snapshot } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { AtlasError } from './errors';
import { addToLabels, type LabelAddition } from './label-add';

type Rect = NodeRecord['rect'];

const node = (id: number, parent: number, rect: Rect): NodeRecord => ({
  id,
  parent,
  depth: 0,
  tag: 'div',
  role: null,
  classes: [],
  attrs: {},
  rect,
  text: { kind: 'none', len: 0 },
  leaf: null,
  scope: [],
});

const nodes: NodeRecord[] = [
  node(0, -1, [0, 0, 1440, 2000]),
  node(1, 0, [0, 0, 300, 100]), // card
  node(2, 1, [10, 10, 80, 20]), // its button
  node(3, 0, [0, 200, 300, 100]), // card
  node(4, 3, [10, 210, 80, 20]), // its button
  node(5, 4, [10, 210, 80, 20]), // the button's only child, same box
  node(6, 0, [0, 400, 0, 20]), // empty box
];

const snapshot = { meta: {}, nodes } as unknown as Snapshot;

const labels: PageLabels = {
  labelsVersion: 1,
  snapshot: { sha256: 'a'.repeat(64), nodeCount: nodes.length, extractorVersion: '0.1.0' },
  status: 'draft',
  reviewedBy: null,
  components: [
    { id: 'card', name: 'Card', synonyms: [], category: 'card', instances: [1, 3], notes: 'Draft: .card' },
  ],
  notes: '',
};

const newButton = {
  kind: 'new',
  id: 'button',
  name: 'Button',
  synonyms: ['CardButton'],
  category: 'control',
} as const;

const add = (addition: Partial<LabelAddition>) =>
  addToLabels(snapshot, labels, {
    target: newButton,
    nodes: [],
    source: '.btn',
    unlabelledOnly: false,
    ...addition,
  });

const rejection = (addition: Partial<LabelAddition>): string => {
  try {
    add(addition);
  } catch (error) {
    if (error instanceof AtlasError && error.code === 'label_rejected') return error.message;
    throw error;
  }
  throw new Error('expected a rejection');
};

describe('addToLabels', () => {
  it('appends a new component with sorted instances and its source in the notes', () => {
    const { labels: next, added } = add({ nodes: [4, 2, 4], notes: 'one per card' });
    expect(added).toEqual([2, 4]);
    expect(next.components[0]).toEqual(labels.components[0]);
    expect(next.components[1]).toEqual({
      id: 'button',
      name: 'Button',
      synonyms: ['CardButton'],
      category: 'control',
      instances: [2, 4],
      notes: 'Draft: .btn. one per card',
    });
  });

  it('extends a component, keeping its identity and appending to its notes', () => {
    const base = add({ nodes: [2] }).labels;
    const { labels: next, added } = addToLabels(snapshot, base, {
      target: { kind: 'extend', id: 'button' },
      nodes: [2, 4],
      source: 'nodes 4',
      unlabelledOnly: false,
    });
    expect(added).toEqual([4]);
    expect(next.components[1]).toMatchObject({
      name: 'Button',
      instances: [2, 4],
      notes: 'Draft: .btn Added: nodes 4',
    });
  });

  it('skips nodes another component has only when asked', () => {
    expect(rejection({ nodes: [1, 2] })).toMatch(/already labelled: 1 \(card\)/);
    expect(add({ nodes: [1, 2], unlabelledOnly: true }).added).toEqual([2]);
    expect(rejection({ nodes: [1, 3], unlabelledOnly: true })).toMatch(/nothing to add from \.btn/);
  });

  it('refuses id clashes and unknown components', () => {
    expect(rejection({ nodes: [2], target: { ...newButton, id: 'card' } })).toMatch(
      /card exists; use --extend/,
    );
    expect(rejection({ nodes: [2], target: { kind: 'extend', id: 'nope' } })).toMatch(/no component nope/);
  });

  it('refuses what check-labels would flag on the new nodes, writing nothing', () => {
    expect(rejection({ nodes: [6] })).toMatch(/node 6 has an empty box/);
    const withButton = add({ nodes: [4] }).labels;
    expect(() =>
      addToLabels(snapshot, withButton, {
        target: { ...newButton, id: 'label' },
        nodes: [5],
        source: 'span',
        unlabelledOnly: false,
      }),
    ).toThrow(/same box as its labelled ancestor 4/);
    const withLabel = add({ nodes: [5] }).labels;
    expect(() =>
      addToLabels(snapshot, withLabel, {
        target: { ...newButton, id: 'wrapper' },
        nodes: [4],
        source: 'button',
        unlabelledOnly: false,
      }),
    ).toThrow(/node 5 has the same box as its labelled ancestor 4/);
  });
});
