import { describe, expect, it } from 'vitest';
import { buildNodes, el, type ElementSpec } from '../testing/snapshot-builder';
import { buildLogicalTree } from '../tree/logical-tree';
import { buildSnapshotTree } from '../tree/snapshot-tree';
import { atomicKind } from './atomic';

/** The atomic kind of the body's first child. */
const kindOf = (spec: ElementSpec) => {
  const logical = buildLogicalTree(buildSnapshotTree(buildNodes(el('body', {}, spec))), 0);
  return atomicKind(logical, 1);
};

const icon = (props = {}) => el('i', { rect: [0, 0, 16, 16], ...props });
const sprite = el('div', { rect: [0, 0, 10, 10], style: { backgroundImage: 'url' } });

describe('atomicKind', () => {
  it('reads buttons and boxed links as controls, a plain link as nothing', () => {
    expect(kindOf(el('button', { role: 'button', text: 'Go' }))).toBe('control');
    expect(kindOf(el('a', { role: 'link', text: 'Buy', style: { backgroundColor: 'rgb(0, 0, 0)' } }))).toBe(
      'control',
    );
    expect(kindOf(el('a', { role: 'link', text: 'Read more', style: { display: 'block' } }))).toBeNull();
  });

  it('reads a link or button holding only an icon as an icon control: the vote arrow, a close ×', () => {
    expect(kindOf(el('a', { role: 'link', style: { display: 'block' } }, sprite))).toBe('icon-control');
    expect(kindOf(el('button', { role: 'button' }, el('span', {}, icon())))).toBe('icon-control');
  });

  it('does not read a link around a product photo as an icon control', () => {
    const photo = el('img', { role: 'img', rect: [0, 0, 200, 200] });
    expect(kindOf(el('a', { role: 'link', style: { display: 'block' } }, photo))).toBeNull();
  });

  it('reads a small painted rounded label as a badge, a large one as nothing', () => {
    const style = { backgroundColor: 'rgb(220, 50, 70)', borderRadius: 'pill' as const };
    expect(kindOf(el('span', { text: 'New', rect: [0, 0, 40, 20], style }))).toBe('badge');
    expect(kindOf(el('span', { text: 'New', rect: [0, 0, 40, 60], style }))).toBeNull();
    expect(
      kindOf(el('span', { text: 'New', rect: [0, 0, 40, 20], style: { borderRadius: 'pill' } })),
    ).toBeNull();
  });

  it('reads a row of three or more identical icons as a rating', () => {
    expect(kindOf(el('p', {}, icon(), icon(), icon(), icon(), icon()))).toBe('rating');
    expect(kindOf(el('p', {}, icon(), icon()))).toBeNull();
    expect(kindOf(el('p', {}, icon(), icon(), el('svg', { leaf: 'svg', rect: [0, 0, 16, 16] })))).toBeNull();
  });
});
