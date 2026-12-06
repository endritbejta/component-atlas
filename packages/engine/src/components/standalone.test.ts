import { describe, expect, it } from 'vitest';
import { buildNodes, el, times } from '../testing/snapshot-builder';
import { buildLogicalTree } from '../tree/logical-tree';
import { buildSnapshotTree } from '../tree/snapshot-tree';
import { standaloneShares } from './standalone';

// Pre-order ids: body 0; card A 1 (header 2, p 3); card B 4 (header 5, p 6); list 7 (items 8, 9, 10); loose header 11.
const header = () => el('div', {}, el('span', { text: 'tag' }), el('img', { role: 'img' }));
const card = () => el('article', { role: 'article' }, header(), el('p', { text: 'body' }));
const page = el(
  'body',
  {},
  card(),
  card(),
  el('ul', { role: 'list' }, ...times(3, el('li', { role: 'listitem', text: 'item' }))),
  header(),
);
const logical = buildLogicalTree(buildSnapshotTree(buildNodes(page)), 0);
const nodeIds = (tag: string) => logical.tree.nodes.filter((n) => n.tag === tag).map((n) => n.id);

describe('standaloneShares', () => {
  const cards = { instances: nodeIds('article'), exempt: false };

  it('scores a piece that sits alone in every host instance 0', () => {
    const pieces = { instances: nodeIds('div').slice(0, 2), exempt: false };
    expect(standaloneShares([cards, pieces], logical)).toEqual([1, 0]);
  });

  it('counts only the instances that sit alone in a host', () => {
    const pieces = { instances: nodeIds('div'), exempt: false };
    expect(standaloneShares([cards, pieces], logical)[1]).toBeCloseTo(1 / 3);
  });

  it('scores several instances in one host, the items of a list, 1', () => {
    const list = { instances: nodeIds('ul'), exempt: false };
    const items = { instances: nodeIds('li'), exempt: false };
    expect(standaloneShares([list, items], logical)).toEqual([1, 1]);
  });

  it('scores an exempt unit, a control or a landmark, 1 wherever it sits', () => {
    const pieces = { instances: nodeIds('div').slice(0, 2), exempt: true };
    expect(standaloneShares([cards, pieces], logical)[1]).toBe(1);
  });
});
