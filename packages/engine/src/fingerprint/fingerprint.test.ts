import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../config';
import { PLAIN_STYLE, buildNodes, el, times, type ElementSpec } from '../testing/snapshot-builder';
import { buildLogicalTree } from '../tree/logical-tree';
import { buildSnapshotTree } from '../tree/snapshot-tree';
import { describeStructure } from './descriptor';
import { computeShapeHashes } from './shape-hash';
import { pathShingles } from './shingles';
import { styleSignature, UNSTYLED_SIGNATURE } from './style-signature';

const logicalOf = (root: ElementSpec) =>
  buildLogicalTree(buildSnapshotTree(buildNodes(root)), DEFAULT_SETTINGS.wrapperRectTolerancePx);
const shapeOf = (root: ElementSpec, depth = 3) => computeShapeHashes(logicalOf(root), depth).at(0, depth);

const link = el('li', { role: 'listitem' }, el('a', { role: 'link', text: 'Item' }));
const nav = (links: number) =>
  el('nav', { role: 'navigation' }, el('ul', { role: 'list' }, ...times(links, link)));

const productCard = (title: string, price: string) =>
  el(
    'article',
    { role: 'article' },
    el('img', { role: 'img' }),
    el(
      'div',
      {},
      el('h3', { role: 'heading', text: title }),
      el('span', { text: { kind: 'price', len: price.length } }),
    ),
    el('button', { role: 'button', text: 'Add to cart' }),
  );

describe('shape hash', () => {
  it('is 16 hex digits', () => {
    expect(shapeOf(nav(3))).toMatch(/^[0-9a-f]{16}$/);
  });

  it('matches a nav with 5 links and one with 8 (run-length collapsing)', () => {
    expect(shapeOf(nav(5))).toBe(shapeOf(nav(8)));
  });

  it('tells one link from several', () => {
    expect(shapeOf(nav(1))).not.toBe(shapeOf(nav(2)));
  });

  it('depends on child order', () => {
    const ab = el('div', {}, el('img', { role: 'img' }), el('p', { text: 'x' }));
    const ba = el('div', {}, el('p', { text: 'x' }), el('img', { role: 'img' }));
    expect(shapeOf(ab)).not.toBe(shapeOf(ba));
  });

  it('does not see past its depth', () => {
    const deep = (leaf: string) =>
      el('div', {}, el('div', {}, el('div', {}, el('div', {}, el(leaf, { text: 'x' })))));
    expect(shapeOf(deep('span'))).toBe(shapeOf(deep('em')));
    expect(shapeOf(deep('span'), 4)).not.toBe(shapeOf(deep('em'), 4));
  });

  it('sees through a transparent wrapper', () => {
    const rect: [number, number, number, number] = [0, 0, 300, 400];
    const card = { ...productCard('A', '$1'), rect };
    const bare = el('li', { role: 'listitem' }, card);
    const wrapped = el('li', { role: 'listitem' }, el('div', { rect: [0, 0, 300, 401] }, card));
    expect(shapeOf(wrapped)).toBe(shapeOf(bare));
  });
});

describe('structure descriptor', () => {
  it('reads like the markup', () => {
    const logical = logicalOf(productCard('Blue shirt', '$12.99'));
    expect(describeStructure(logical, computeShapeHashes(logical, 3), 0)).toBe(
      'article(img, div(h3, span[price]), button)',
    );
  });

  it('shows runs with + and cuts at the hash depth', () => {
    const logical = logicalOf(nav(6));
    expect(describeStructure(logical, computeShapeHashes(logical, 2), 0)).toBe('nav(ul(li(…)+))');
  });
});

describe('path shingles', () => {
  it('lists root-relative label paths up to the depth', () => {
    const logical = logicalOf(productCard('Blue shirt', '$12.99'));
    expect(pathShingles(logical, 0, 4)).toEqual([
      'article',
      'article>button',
      'article>div',
      'article>div>h3',
      'article>div>span[price]',
      'article>img',
    ]);
  });

  it('stops at the depth', () => {
    const logical = logicalOf(nav(2));
    expect(pathShingles(logical, 0, 1)).toEqual(['nav', 'nav>ul']);
  });
});

describe('style signature', () => {
  it('summarises the root style coarsely', () => {
    const signature = styleSignature({
      ...PLAIN_STYLE,
      backgroundColor: 'rgb(37, 99, 235)',
      color: 'rgb(255, 255, 255)',
      borderRadius: '5-12',
      boxShadow: true,
      fontSize: 14,
      fontWeight: 600,
    });
    expect(signature).toBe('bg:26e fg:fff bd:none r:5-12 sh:1 fs:m fw:7 op:1');
  });

  it('ignores padding and width, which vary with size variants and containers', () => {
    const base = PLAIN_STYLE;
    expect(styleSignature({ ...base, padding: [4, 8, 4, 8], width: 'fill' })).toBe(
      styleSignature({ ...base, padding: [12, 24, 12, 24], width: 'intrinsic' }),
    );
  });

  it('marks unstyled nodes', () => {
    expect(styleSignature(undefined)).toBe(UNSTYLED_SIGNATURE);
  });
});
