import type { NodeRecord, PageLabels, Snapshot } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { checkLabels } from './label-check';

type Rect = NodeRecord['rect'];

function node(id: number, parent: number, rect: Rect, hidden?: NodeRecord['hidden']): NodeRecord {
  return {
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
    ...(hidden ? { hidden } : {}),
  };
}

const nodes: NodeRecord[] = [
  node(0, -1, [0, 0, 1440, 2000]),
  node(1, 0, [0, 0, 300, 100]), // card
  node(2, 1, [0, 0, 300, 100]), // its only child, same box
  node(3, 2, [10, 10, 80, 20]), // button inside
  node(4, 0, [0, 200, 0, 40]), // empty box
  node(5, 0, [0, 300, 200, 200], 'menu'),
  node(6, 0, [-10000, 0, 1, 1]), // sr-only
  node(7, 0, [1500, 400, 300, 100]), // past the right edge: a carousel slide
];

const snapshot: Snapshot = {
  meta: {
    snapshotVersion: 1,
    extractorVersion: '0.1.0',
    url: 'https://example.test/',
    viewport: { width: 1440, height: 900 },
    devicePixelRatio: 1,
    documentSize: { width: 1440, height: 2000 },
    counts: { nodes: nodes.length, visited: nodes.length, styled: 0, omitted: 0, shadowRoots: 0 },
    truncated: false,
    settled: true,
    durations: { stabilise: 0, deepScan: 0, structure: 0, styles: 0, total: 0 },
  },
  nodes,
};

function labels(components: Record<string, number[]>): PageLabels {
  return {
    labelsVersion: 1,
    snapshot: { sha256: 'a'.repeat(64), nodeCount: nodes.length, extractorVersion: '0.1.0' },
    status: 'draft',
    reviewedBy: null,
    components: Object.entries(components).map(([id, instances]) => ({
      id,
      name: id,
      synonyms: [],
      category: 'other',
      instances,
    })),
    notes: '',
  };
}

const kinds = (components: Record<string, number[]>) =>
  checkLabels(snapshot, labels(components)).map(({ kind, component, node }) => ({ kind, component, node }));

describe('checkLabels', () => {
  it('passes a card, a nested button and a slide past the right edge', () => {
    expect(kinds({ card: [1], button: [3], slide: [7] })).toEqual([]);
  });

  it('flags a node labelled together with its same-box wrapper, in any component', () => {
    expect(kinds({ card: [1], inner: [2] })).toEqual([{ kind: 'same-box', component: 'inner', node: 2 }]);
    expect(kinds({ card: [1, 2] })).toEqual([{ kind: 'same-box', component: 'card', node: 2 }]);
  });

  it('flags empty, hidden and parked-off-page nodes', () => {
    expect(kinds({ odd: [4, 5, 6] })).toEqual([
      { kind: 'empty-box', component: 'odd', node: 4 },
      { kind: 'hidden-node', component: 'odd', node: 5 },
      { kind: 'off-page', component: 'odd', node: 6 },
    ]);
  });

  it('leaves out-of-range ids to the schema', () => {
    expect(kinds({ card: [99] })).toEqual([]);
  });
});
