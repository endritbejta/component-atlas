import type { StyleVector } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { PLAIN_STYLE } from '../testing/snapshot-builder';
import { hasPaint, hasVisibleBox, isPainted } from './style-facts';

const style = (overrides: Partial<StyleVector>): StyleVector => ({ ...PLAIN_STYLE, ...overrides });

describe('isPainted', () => {
  it.each<readonly [string, Partial<StyleVector>, boolean]>([
    ['a background', { backgroundColor: 'rgb(0, 0, 0)' }, true],
    ['a shadow', { boxShadow: true }, true],
    ['a border all round', { borderStyle: 'solid', borderWidth: [1, 1, 1, 1] }, true],
    ['a border underneath only (a dotted abbr)', { borderStyle: 'dotted', borderWidth: [0, 0, 1, 0] }, false],
    ['rounded corners alone', { borderRadius: '1-4' }, false],
    ['padding alone', { padding: [4, 4, 4, 4] }, false],
  ])('%s → %s', (_, overrides, expected) => {
    expect(isPainted(style(overrides))).toBe(expected);
  });

  it('is stricter than hasVisibleBox, which counts any border and the radius', () => {
    expect(hasVisibleBox(style({ borderRadius: '1-4' }))).toBe(true);
    expect(hasVisibleBox(style({ borderStyle: 'dotted', borderWidth: [0, 0, 1, 0] }))).toBe(true);
  });

  it('reads an unstyled node as unpainted', () => {
    expect(isPainted(undefined)).toBe(false);
  });
});

describe('hasPaint', () => {
  it.each<readonly [string, Partial<StyleVector>, boolean]>([
    ['a background', { backgroundColor: 'rgb(0, 0, 0)' }, true],
    ['a background image', { backgroundImage: 'gradient' }, true],
    ['a shadow', { boxShadow: true }, true],
    [
      'a divider underneath (it shows where the row is)',
      { borderStyle: 'solid', borderWidth: [0, 0, 1, 0] },
      true,
    ],
    ['rounded corners alone (they round a box nobody draws)', { borderRadius: '1-4' }, false],
    ['padding alone', { padding: [4, 4, 4, 4] }, false],
  ])('%s → %s', (_, overrides, expected) => {
    expect(hasPaint(style(overrides))).toBe(expected);
  });

  it('is false without a style vector', () => {
    expect(hasPaint(undefined)).toBe(false);
  });
});
