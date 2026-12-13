import { describe, expect, it } from 'vitest';
import { buildNodes, el, type ElementSpec } from '../testing/snapshot-builder';
import { buildLogicalTree, sameBox } from './logical-tree';
import { buildSnapshotTree } from './snapshot-tree';

const RECT = [0, 0, 300, 200] as const;
const logical = (root: ElementSpec) => buildLogicalTree(buildSnapshotTree(buildNodes(root)), 1);

/** A div around a card, with the same rect as the card unless overridden. */
const wrapper = (props: Parameters<typeof el>[1], child: ElementSpec) =>
  el('div', { rect: [...RECT], ...props }, child);
const card = el(
  'article',
  { role: 'article', rect: [...RECT] },
  el('h3', { text: 'Title' }),
  el('p', { text: 'Body' }),
);

describe('wrapper collapsing', () => {
  it('collapses a transparent wrapper into its only child', () => {
    const tree = logical(el('main', {}, wrapper({}, card)));
    // main (0) > div (1) > article (2) > h3 (3), p (4)
    expect(tree.nodes).toEqual([0, 2, 3, 4]);
    expect(tree.childrenOf(0)).toEqual([2]);
    expect(tree.logicalOf[1]).toBe(2);
    expect(tree.outerOf[2]).toBe(1);
  });

  it('collapses a chain of wrappers into the innermost node', () => {
    const tree = logical(el('main', {}, wrapper({}, wrapper({}, card))));
    expect(tree.childrenOf(0)).toEqual([3]);
    expect(tree.outerOf[3]).toBe(1);
  });

  it('tolerates a 1 px rect difference', () => {
    const tree = logical(el('main', {}, wrapper({ rect: [0, 0, 301, 201] }, card)));
    expect(tree.childrenOf(0)).toEqual([2]);
  });

  it.each<[string, Parameters<typeof el>[1]]>([
    ['a different rect', { rect: [0, 0, 320, 200] }],
    ['box styling', { style: { padding: [8, 8, 8, 8] } }],
    ['a background', { style: { backgroundColor: 'rgb(255, 255, 255)' } }],
    ['a role', { role: 'region' }],
    ['text of its own', { text: 'Featured' }],
  ])('keeps a wrapper with %s', (_, props) => {
    const tree = logical(el('main', {}, wrapper(props, card)));
    expect(tree.childrenOf(0)).toEqual([1]);
  });

  it('keeps a custom element, whose tag names the component', () => {
    const tree = logical(el('main', {}, el('product-card', { rect: [...RECT] }, card)));
    expect(tree.childrenOf(0)).toEqual([1]);
  });

  it('keeps a node with two children, whatever its rect', () => {
    const tree = logical(el('main', {}, el('div', { rect: [...RECT] }, card, card)));
    expect(tree.nodes).toContain(1);
  });
});

describe('sameBox', () => {
  it('reads rects within the tolerance as one box, and any edge beyond it as two', () => {
    const [outer, inner] = buildNodes(el('li', { rect: [0, 0, 100, 40] }, el('a', { rect: [1, 0, 99, 41] })));
    if (!outer || !inner) throw new Error('no nodes');
    expect(sameBox(outer, inner, 1)).toBe(true);
    expect(sameBox(outer, inner, 0)).toBe(false);
  });
});
