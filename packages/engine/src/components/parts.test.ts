import type { Component } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { analyzeSnapshot } from '../analyze';
import { buildNodes, buildSnapshot, el, times, type ElementSpec } from '../testing/snapshot-builder';
import { buildLogicalTree } from '../tree/logical-tree';
import { buildSnapshotTree } from '../tree/snapshot-tree';
import { assignParts } from './parts';

/** Box-styled, so every one of these is a candidate. */
const price = el('span', {
  text: { kind: 'price', len: 5, sample: '$9.99' },
  style: { backgroundColor: 'rgb(255, 0, 0)' },
});
const badge = el('span', {
  text: 'Sale',
  style: { backgroundColor: 'rgb(0, 128, 0)', borderRadius: 'pill' },
});
const button = el('button', { role: 'button', text: 'Buy', style: { backgroundColor: 'rgb(0, 0, 0)' } });
const title = el('h3', { role: 'heading', text: 'Title' });

const card = (...extra: ElementSpec[]) =>
  el('article', { role: 'article', style: { boxShadow: true } }, el('img', { role: 'img' }), title, ...extra);

const analyse = (...children: ElementSpec[]) => analyzeSnapshot(buildSnapshot(el('body', {}, ...children)));

const find = (components: readonly Component[], descriptor: string) =>
  components.find((component) => component.descriptor === descriptor);

const topLevel = (components: readonly Component[]) => components.map((c) => c.descriptor).sort();

describe('parts rule', () => {
  it('folds a cluster that sits once in every card into the card', () => {
    const { components } = analyse(...times(3, card(price)));
    const cards = find(components, 'article(img, h3, span[price])');
    expect(cards?.parts.map((p) => [p.descriptor, p.instanceCount, p.coverage, p.outside])).toEqual([
      ['span[price]', 3, 1, 0],
    ]);
    expect(topLevel(components)).not.toContain('span[price]');
  });

  it('keeps the parts strictly inside their parent’s instances', () => {
    const { components } = analyse(...times(3, card(price)));
    const cards = find(components, 'article(img, h3, span[price])');
    const nodes = buildNodes(el('body', {}, ...times(3, card(price))));
    for (const part of cards?.parts ?? []) {
      for (const node of part.instances) {
        let parent = nodes[node]?.parent ?? -1;
        while (parent !== -1 && !cards?.instances.includes(parent)) parent = nodes[parent]?.parent ?? -1;
        expect(parent).not.toBe(-1);
      }
    }
  });

  it('records an optional part with the share of cards that have it', () => {
    // Enough structure that the cards with and without a badge cluster into one component.
    const meta = el('div', {}, el('p', { text: 'a' }), el('p', { text: 'b' }));
    const tags = el(
      'ul',
      { role: 'list' },
      el('li', { role: 'listitem', text: 'x' }),
      el('li', { role: 'listitem', text: 'y' }),
    );
    const rich = (...extra: ElementSpec[]) => card(el('p', { text: 'Blurb' }), meta, tags, price, ...extra);
    const { components } = analyse(rich(badge), rich(badge), rich(), rich());
    const cards = components.filter((c) => c.tag === 'article');
    expect(cards.map((c) => [c.instanceCount, c.atoms.length])).toEqual([[4, 2]]);
    const optional = cards[0]?.parts.find((part) => part.descriptor === 'span');
    expect(optional?.coverage).toBe(0.5);
  });

  it('keeps genuinely standalone reuse top-level: the same unit also outside the cards', () => {
    const { components } = analyse(...times(3, card(price)), el('div', {}, ...times(3, price)));
    expect(topLevel(components)).toContain('span[price]');
  });

  it('keeps repeated children top-level: several per parent are list items, not parts', () => {
    const item = el(
      'li',
      { role: 'listitem', style: { backgroundColor: 'rgb(9, 9, 9)' } },
      title,
      el('p', { text: 'x' }),
    );
    const list = el('ul', { role: 'list', style: { boxShadow: true } }, ...times(3, item));
    const { components } = analyse(list, list);
    expect(topLevel(components)).toContain('li(h3, p)');
    expect(find(components, 'ul(li(h3, p)+)')?.parts).toEqual([]);
  });

  it('keeps landmarks top-level wherever they sit', () => {
    const nav = el(
      'nav',
      { role: 'navigation' },
      el('a', { role: 'link', text: 'More' }),
      el('a', { role: 'link', text: 'Less' }),
    );
    const { components } = analyse(...times(2, card(nav)));
    expect(components.filter((c) => c.landmark).map((c) => c.role)).toEqual(['navigation']);
  });

  it('folds a landmark inside another landmark into it: the header’s navigation', () => {
    const nav = el(
      'nav',
      { role: 'navigation' },
      el('a', { role: 'link', text: 'More' }),
      el('a', { role: 'link', text: 'Less' }),
    );
    const { components } = analyse(el('header', { role: 'banner' }, nav), ...times(2, card(price)));
    const header = components.find((c) => c.role === 'banner');
    expect(header?.parts.map((p) => p.role)).toEqual(['navigation']);
    expect(components.some((c) => c.role === 'navigation')).toBe(false);
  });

  it('keeps an atomic control top-level even once per card', () => {
    const { components } = analyse(...times(3, card(price, button)));
    expect(topLevel(components)).toContain('button');
  });

  it('folds a control that is all its host holds: the link filling a list item', () => {
    const link = el('a', { role: 'link', text: 'Docs', rect: [0, 0, 120, 40], style: { display: 'block' } });
    const item = el('li', { role: 'listitem', rect: [0, 0, 120, 40] }, link);
    const { components } = analyse(el('ul', { role: 'list' }, ...times(4, item)));
    expect(find(components, 'li(a)')?.parts.map((p) => p.descriptor)).toEqual(['a']);
  });

  it('keeps a framed box top-level: a card alone in a plain grid cell is not a part of the cell', () => {
    const cell = el('li', { role: 'listitem' }, card(price));
    const { components } = analyse(el('ul', { role: 'list' }, ...times(3, cell)));
    expect(topLevel(components)).toContain('article(img, h3, span[price])');
  });

  it('leaves both clusters of a containment cycle top-level', () => {
    // div0 > div1 > div2 > div3: A = {0, 2}, B = {1, 3}; at share 0.5 each would fold into the other.
    const nested = el('div', {}, el('div', {}, el('div', {}, el('div', {}, el('p', { text: 'x' })))));
    const logical = buildLogicalTree(buildSnapshotTree(buildNodes(nested)), 0);
    const result = assignParts(
      [
        { instances: [0, 2], landmark: false, atomic: false },
        { instances: [1, 3], landmark: false, atomic: false },
      ],
      logical,
      0.5,
    );
    expect(result.topLevel).toEqual([0, 1]);
    expect(result.partsOf.size).toBe(0);
  });
});
