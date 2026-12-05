import { describe, expect, it } from 'vitest';
import { buildNodes, el, type ElementSpec } from '../testing/snapshot-builder';
import { buildLogicalTree } from '../tree/logical-tree';
import { buildSnapshotTree } from '../tree/snapshot-tree';
import { agreedText, blockLabel, controlLabel, landmarkLabel, type InstanceLabel } from './text-evidence';

/** The logical tree of `body > spec`, and the logical id of `spec`'s root (node 1, unless wrapped). */
const tree = (spec: ElementSpec) => {
  const logical = buildLogicalTree(buildSnapshotTree(buildNodes(el('body', {}, spec))), 1);
  return { logical, root: logical.logicalOf[1] ?? 1 };
};

const controlOf = (spec: ElementSpec) => {
  const { logical, root } = tree(spec);
  return controlLabel(logical, root);
};

describe('controlLabel: a control’s accessible name', () => {
  it('prefers aria-label, as a screen reader does', () => {
    expect(controlOf(el('button', { role: 'button', attrs: { 'aria-label': 'Add to wishlist' } }))).toEqual({
      phrase: 'add to wishlist',
      source: 'aria-label',
    });
  });

  it('reads the visible text of the whole control, in order', () => {
    const link = el('a', { role: 'link' }, el('span', { text: 'Learn' }), el('span', { text: 'more →' }));
    expect(controlOf(link)).toEqual({ phrase: 'learn more', source: 'text' });
  });

  it('falls back to the title, then to the label of the icon it shows', () => {
    expect(controlOf(el('button', { role: 'button', attrs: { title: 'Copy link' } }, el('svg', {})))).toEqual(
      { phrase: 'copy link', source: 'title' },
    );
    expect(controlOf(el('a', { role: 'link' }, el('img', { attrs: { alt: 'Facebook' } })))).toEqual({
      phrase: 'facebook',
      source: 'icon label',
    });
  });

  // Correctness and privacy: what one instance shows is its content, never a label.
  it('has no visible-text label when the text holds a price, a number, a date or a sentence', () => {
    const priced = el(
      'button',
      { role: 'button' },
      el('span', { text: 'Add' }),
      el('span', { text: { kind: 'price', len: 5, sample: '$9.99' } }),
    );
    expect(controlOf(priced)).toBeNull();
    const cut = 'A sentence much longer than any sample keeps';
    expect(
      controlOf(el('a', { role: 'link', text: { kind: 'long', len: cut.length, sample: cut.slice(0, 40) } })),
    ).toBeNull();
  });

  it('has none for a control that shows nothing readable', () => {
    expect(controlOf(el('button', { role: 'button' }, el('svg', {})))).toBeNull();
  });
});

describe('landmarkLabel: what the author called a region', () => {
  it('reads aria-label first, then the first heading', () => {
    const nav = el(
      'nav',
      { role: 'navigation', attrs: { 'aria-label': 'Related' } },
      el('h2', { text: 'Other' }),
    );
    expect(landmarkLabel(tree(nav).logical, tree(nav).root)).toEqual({
      phrase: 'related',
      source: 'aria-label',
    });
    const aside = el(
      'aside',
      { role: 'complementary' },
      el('h2', { role: 'heading', text: 'On this page' }),
      el('a', { role: 'link', text: 'Overview' }),
    );
    expect(landmarkLabel(tree(aside).logical, tree(aside).root)).toEqual({
      phrase: 'on this page',
      source: 'heading',
    });
  });

  it('takes a heading only when it is the landmark’s only one: a sidebar’s first section title is not its name', () => {
    const sidebar = el(
      'aside',
      { role: 'complementary' },
      el('h2', { role: 'heading', text: 'Getting started' }),
      el('a', { role: 'link', text: 'Install' }),
      el('h2', { role: 'heading', text: 'Essentials' }),
      el('a', { role: 'link', text: 'Templates' }),
    );
    expect(landmarkLabel(tree(sidebar).logical, tree(sidebar).root)).toBeNull();
  });

  it('has none without either', () => {
    const nav = el('nav', { role: 'navigation' }, el('a', { role: 'link', text: 'Home' }));
    expect(landmarkLabel(tree(nav).logical, tree(nav).root)).toBeNull();
  });
});

describe('blockLabel: a card or list item', () => {
  it('reads only an aria-label, never the text the block shows', () => {
    const labelled = el('div', { attrs: { 'aria-label': 'Shopping tile' } }, el('h3', { text: 'Shoes' }));
    expect(blockLabel(tree(labelled).logical, tree(labelled).root)).toEqual({
      phrase: 'shopping tile',
      source: 'aria-label',
    });
    const plain = el('div', {}, el('h3', { text: 'Shoes' }));
    expect(blockLabel(tree(plain).logical, tree(plain).root)).toBeNull();
  });
});

describe('agreedText: the label most instances share', () => {
  const label = (phrase: string): InstanceLabel => ({ phrase, source: 'text' });

  it('returns the phrase at least `consensus` of the instances show, with the count', () => {
    const labels = [...Array.from({ length: 4 }, () => label('learn more')), label('learn more about ai')];
    expect(agreedText(labels, 0.8)).toEqual({
      phrase: 'learn more',
      source: 'text',
      agreeing: 4,
      instances: 5,
    });
    expect(agreedText(labels, 0.9)).toBeNull();
  });

  it('never names by one instance’s content: headlines that differ agree on nothing', () => {
    expect(agreedText([label('sonos adds widgets'), label('apple ships ios'), null], 0.8)).toBeNull();
  });

  it('counts instances without a label against the share', () => {
    expect(agreedText([label('next'), null], 0.8)).toBeNull();
  });

  it('breaks ties alphabetically, whatever the instance order', () => {
    const a = [label('open'), label('close')];
    expect(agreedText(a, 0.5)?.phrase).toBe('close');
    expect(agreedText([...a].reverse(), 0.5)?.phrase).toBe('close');
  });
});
