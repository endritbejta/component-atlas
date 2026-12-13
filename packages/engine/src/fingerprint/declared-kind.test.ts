import { describe, expect, it } from 'vitest';
import { buildNodes, el, type ElementSpec } from '../testing/snapshot-builder';
import { declaration, declaredKind, headWord } from './declared-kind';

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

describe('declaration', () => {
  const declared = (classes: string[]) => {
    const [node] = buildNodes(el('span', { classes }));
    if (!node) throw new Error('no node');
    return declaration(node);
  };

  it('gives the noun the author declared, read in their spelling', () => {
    // Lowercased, `muicheckbox` would hide the word; the humps of the fused prefix are breaks.
    expect(declared(['MuiButtonBase-root', 'MuiCheckbox-root'])).toEqual({
      kind: 'control',
      noun: 'Checkbox',
      category: 'form',
    });
    expect(declared(['btn', 'btn-primary'])).toEqual({
      kind: 'control',
      noun: 'Button',
      category: 'control',
    });
  });

  it('reads a CSS module’s token without its hash', () => {
    expect(declared(['tag_tag___4XRl'])).toEqual({ kind: 'indicator', noun: 'Tag', category: 'indicator' });
  });

  it('declares nothing for a list of them or a wrapper of one', () => {
    expect(declared(['tags'])).toBeNull();
    expect(declared(['button-wrapper'])).toBeNull();
  });
});
