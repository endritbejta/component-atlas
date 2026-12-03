import type { StyleVector } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../config';
import { buildNodes, el, type ElementSpec } from '../testing/snapshot-builder';
import { buildLogicalTree } from '../tree/logical-tree';
import { buildSnapshotTree } from '../tree/snapshot-tree';
import { Nesting, type Fit } from './nesting';

const paint: Partial<StyleVector> = { backgroundColor: 'rgb(240, 240, 240)', padding: [8, 8, 8, 8] };
const text = (value: string) => el('span', { text: value });

/** How node 1 (the host's only child) fits in node 0. */
function fitOf(host: ElementSpec): Fit {
  const logical = buildLogicalTree(
    buildSnapshotTree(buildNodes(host)),
    DEFAULT_SETTINGS.wrapperRectTolerancePx,
  );
  return new Nesting([{ instances: [0] }, { instances: [1] }], logical).fit(0, 1);
}

const box = el('div', { style: paint }, text('a'), text('b'));

describe('Nesting.fit', () => {
  it('frames a painted box in a plain block: the box is the unit, the block its slot', () => {
    expect(fitOf(el('div', {}, box))).toBe('framed');
  });

  it('takes a painted box filling a list item as the item itself: the list declares the item', () => {
    expect(fitOf(el('li', { role: 'listitem' }, box))).toBe('whole');
  });

  it('takes a painted box filling a link as the link’s face: the link is what the user clicks', () => {
    expect(fitOf(el('a', { role: 'link' }, box))).toBe('whole');
  });

  it('frames a painted button inside a bare link: a control in a control is still the unit', () => {
    const button = el('button', { role: 'button', style: paint }, text('Buy'), text('now'));
    expect(fitOf(el('a', { role: 'link' }, button))).toBe('framed');
  });

  it('frames a declared unit in a generic host, and not in another unit', () => {
    const article = el('article', { role: 'article' }, text('a'), text('b'));
    expect(fitOf(el('li', { role: 'listitem' }, article))).toBe('framed');
    expect(fitOf(el('figure', {}, article))).toBe('whole');
  });

  it('reads a child beside siblings as a piece', () => {
    const logical = buildLogicalTree(
      buildSnapshotTree(buildNodes(el('div', {}, box, text('c')))),
      DEFAULT_SETTINGS.wrapperRectTolerancePx,
    );
    expect(new Nesting([{ instances: [0] }, { instances: [1] }], logical).fit(0, 1)).toBe('piece');
  });
});
