import { describe, expect, it } from 'vitest';
import { buildNodes, el, type ElementSpec } from '../testing/snapshot-builder';
import { declaredKind, headWord } from './declared-kind';

const kindOf = (spec: ElementSpec) => {
  const [node] = buildNodes(spec);
  if (!node) throw new Error('no node');
  return declaredKind(node);
};

describe('headWord', () => {
  it.each([
    ['meta-data-tag', 'tag'],
    ['MetaDataTagStyled', 'tag'],
    ['chip-root', 'chip'],
    ['productcard', 'card'],
    ['button-wrapper', 'wrapper'],
    ['tags', 'tags'],
  ])('%s → %s', (text, head) => {
    expect(headWord(text)).toBe(head);
  });

  it('finds no head in a token made only of self suffixes', () => {
    expect(headWord('root')).toBeNull();
    expect(headWord('')).toBeNull();
  });
});

describe('declaredKind', () => {
  it('reads controls and indicators from the class tokens the author wrote', () => {
    expect(kindOf(el('a', { classes: ['btn', 'btn-primary'] }))).toBe('control');
    expect(kindOf(el('span', { classes: ['radio'] }))).toBe('control');
    expect(kindOf(el('div', { classes: ['tag_tag___4XRl'] }))).toBe('indicator');
    expect(kindOf(el('span', { classes: ['status-pill'] }))).toBe('indicator');
  });

  it('reads the test id too', () => {
    expect(kindOf(el('span', { attrs: { 'data-testid': 'card-metadata-tag' } }))).toBe('indicator');
  });

  it('ignores lists of them, wrappers around them and other words', () => {
    expect(kindOf(el('ul', { classes: ['tags'] }))).toBeNull();
    expect(kindOf(el('div', { classes: ['badge-list'] }))).toBeNull();
    expect(kindOf(el('div', { classes: ['button-wrapper'] }))).toBeNull();
    expect(kindOf(el('div', { classes: ['card'] }))).toBeNull();
    // Utility classes are not the author's words for the unit.
    expect(kindOf(el('div', { classes: ['rounded-md', 'inline-flex'] }))).toBeNull();
  });
});
