import type { NodeRecord } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { EngineError } from '../errors';
import { buildNodes, el } from '../testing/snapshot-builder';
import { buildSnapshotTree } from './snapshot-tree';

describe('buildSnapshotTree', () => {
  const nodes = buildNodes(el('body', {}, el('ul', {}, el('li'), el('li')), el('p')));

  it('lists element children in document order', () => {
    expect(buildSnapshotTree(nodes).children).toEqual([[1, 4], [2, 3], [], [], []]);
  });

  it('counts each subtree, the root included', () => {
    expect([...buildSnapshotTree(nodes).subtreeSize]).toEqual([5, 3, 1, 1, 1]);
  });

  it('accepts an empty snapshot', () => {
    expect(buildSnapshotTree([]).children).toEqual([]);
  });

  /** The nodes with one record patched. */
  const broken = (index: number, patch: Partial<NodeRecord>): NodeRecord[] =>
    nodes.map((node) => (node.id === index ? { ...node, ...patch } : node));

  it.each([
    ['an id that is not the index', broken(2, { id: 7 })],
    ['a root with a parent', broken(0, { parent: 3 })],
    ['a parent after its child', broken(2, { parent: 4 })],
    // p (4) claims li (2) as parent, but li's subtree closed when ul's second child began.
    ['a subtree that is not contiguous', broken(4, { parent: 2 })],
  ])('rejects %s', (_, malformed) => {
    expect(() => buildSnapshotTree(malformed)).toThrow(EngineError);
    expect(() => buildSnapshotTree(malformed)).toThrow(/malformed/);
  });
});
