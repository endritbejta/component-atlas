import type { NodeRecord, Snapshot } from '@component-atlas/schema';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AtlasError } from './errors';
import { DEFAULT_PAGES_DIR, loadFixture } from './fixtures';
import { snapshotDom } from './snapshot-dom';

/** The fields the DOM rebuild reads; the rest are filler a real snapshot would carry. */
function node(id: number, parent: number, tag: string, classes: string[] = [], attrs = {}): NodeRecord {
  return {
    id,
    parent,
    depth: 0,
    tag,
    role: null,
    classes,
    attrs,
    rect: [0, 0, 10, 10],
    text: { kind: 'none', len: 0 },
    leaf: null,
    scope: [],
  };
}

function snapshot(nodes: NodeRecord[]): Snapshot {
  return {
    meta: {
      snapshotVersion: 1,
      extractorVersion: '0.1.0',
      url: 'https://example.test/',
      viewport: { width: 1440, height: 900 },
      devicePixelRatio: 1,
      documentSize: { width: 1440, height: 900 },
      counts: { nodes: nodes.length, visited: nodes.length, styled: 0, omitted: 0, shadowRoots: 0 },
      truncated: false,
      settled: true,
      durations: { stabilise: 0, deepScan: 0, structure: 0, styles: 0, total: 0 },
    },
    nodes,
  };
}

const page = snapshot([
  node(0, -1, 'html'),
  node(1, 0, 'body'),
  node(2, 1, 'ul', ['list']),
  node(3, 2, 'li', ['item', 'item--active']),
  node(4, 3, 'a', [], { href: '/one', 'aria-label': 'One' }),
  node(5, 2, 'li', ['item']),
  node(6, 5, 'a', [], { href: '/two' }),
  node(7, 1, 'product-card', ['card']),
  node(8, 7, 'a', [], { href: '/three' }),
]);

describe('snapshotDom', () => {
  it('maps CSS matches back to node ids, ascending', () => {
    const dom = snapshotDom(page);
    expect(dom.select('li.item')).toEqual([3, 5]);
    expect(dom.select('.item--active > a')).toEqual([4]);
    expect(dom.select('a[aria-label=One], product-card')).toEqual([4, 7]);
    expect(dom.select('ul > li:not(.item--active)')).toEqual([5]);
  });

  it('matches kept attributes and custom elements', () => {
    const dom = snapshotDom(page);
    expect(dom.select('a[href^="/t"]')).toEqual([6, 8]);
    expect(dom.select('product-card a')).toEqual([8]);
  });

  it('scopes a query to the descendants of one node', () => {
    const dom = snapshotDom(page);
    expect(dom.selectWithin(2, 'a')).toEqual([4, 6]);
    expect(dom.selectWithin(3, 'li')).toEqual([]);
  });

  it('keeps nodes with tags createElement rejects, so their subtree stays selectable', () => {
    const dom = snapshotDom(
      snapshot([node(0, -1, 'html'), node(1, 0, '1bad'), node(2, 1, 'span', ['inner'])]),
    );
    expect(dom.select('.inner')).toEqual([2]);
  });

  it('rejects a malformed selector with a typed error', () => {
    expect(() => snapshotDom(page).select('li[')).toThrow(AtlasError);
    expect(() => snapshotDom(page).selectWithin(99, 'a')).toThrow(AtlasError);
  });

  it('resolves the selectors of an existing draft to the same nodes', async () => {
    // shop-books-toscrape's draft was written from these selectors before this resolver existed.
    const { snapshot: books } = await loadFixture(path.join(DEFAULT_PAGES_DIR, 'shop-books-toscrape'));
    const dom = snapshotDom(books);
    expect(dom.select('article.product_pod')).toEqual([
      137, 156, 175, 194, 213, 232, 251, 270, 289, 308, 327, 346, 365, 384, 403, 422, 441, 460, 479, 498,
    ]);
    expect(dom.select('ul.pager')).toEqual([517]);
  });
});
