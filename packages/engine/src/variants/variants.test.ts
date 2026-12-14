import { describe, expect, it } from 'vitest';
import { analyzeSnapshot } from '../analyze';
import type { ExactAtom } from '../atoms/exact-atoms';
import { NO_ARRANGEMENT } from '../fingerprint/arrangement';
import type { Candidate } from '../fingerprint/fingerprint';
import { buildSnapshot, el, times } from '../testing/snapshot-builder';
import { colourName } from './colour-name';
import { DEFAULT_VARIANT_LABEL, deriveVariants } from './derive';

const SIGNATURE = 'bg:07f fg:fff bd:box r:1-4 sh:0 fs:m fw:4 op:1';

const member = (node: number, modifiers: string[], shingles: string[]): Candidate => ({
  node,
  outer: node,
  tag: 'button',
  role: 'button',
  landmark: false,
  atomic: 'control',
  context: 'div',
  parent: -1,
  shapeHash: 'aaaa',
  styleSignature: SIGNATURE,
  shingles,
  descriptor: 'button',
  classes: { tokens: ['btn'], modifiers, scopes: [] },
  omittedRepeats: 0,
  arrangement: NO_ARRANGEMENT,
});

const atom = (
  id: string,
  count: number,
  { signature = SIGNATURE, modifiers = [] as string[], shingles = ['button'] } = {},
): ExactAtom => ({
  id,
  key: id,
  shapeHash: 'aaaa',
  styleSignature: signature,
  landmark: false,
  members: Array.from({ length: count }, (_, i) => member(i, modifiers, shingles)),
  instanceCount: count,
});

const labels = (atoms: ExactAtom[]) => deriveVariants(atoms).map((v) => [v.label, v.instanceCount]);

describe('deriveVariants', () => {
  it('calls the most common look default and labels the rest by colour', () => {
    expect(
      labels([atom('a', 5), atom('b', 2, { signature: SIGNATURE.replace('bg:07f', 'bg:d34') })]),
    ).toEqual([
      [DEFAULT_VARIANT_LABEL, 5],
      ['red', 2],
    ]);
  });

  it('prefers the class modifier, then structure, then style', () => {
    const danger = atom('b', 1, { signature: SIGNATURE.replace('bg:07f', 'bg:d34'), modifiers: ['danger'] });
    const withIcon = atom('c', 1, { shingles: ['button', 'button>svg'] });
    expect(labels([atom('a', 3), danger, withIcon])).toEqual([
      [DEFAULT_VARIANT_LABEL, 3],
      ['+ icon', 1],
      ['danger, red', 1],
    ]);
  });

  it('describes dimmed, bold, larger and missing parts', () => {
    const base = atom('a', 4, { shingles: ['button', 'button>img'] });
    const disabled = atom('b', 1, {
      signature: SIGNATURE.replace('op:1', 'op:dim'),
      shingles: ['button', 'button>img'],
    });
    const plain = atom('c', 1, { signature: SIGNATURE.replace('fs:m', 'fs:l').replace('fw:4', 'fw:7') });
    expect(labels([base, disabled, plain])).toEqual([
      [DEFAULT_VARIANT_LABEL, 4],
      ['dimmed', 1],
      ['no image, bold', 1],
    ]);
  });

  it('joins an atom with no visible difference to the default, and atoms with one label to one variant', () => {
    const variants = deriveVariants([
      atom('a', 3),
      atom('b', 1),
      atom('c', 2, { modifiers: ['active'] }),
      atom('d', 1, { modifiers: ['active'] }),
    ]);
    expect(variants.map((v) => [v.label, v.atoms.map((a) => a.id)])).toEqual([
      [DEFAULT_VARIANT_LABEL, ['a', 'b']],
      ['active', ['c', 'd']],
    ]);
  });

  it('puts every atom in exactly one variant, whatever the input order', () => {
    const atoms = [atom('a', 3), atom('b', 2, { modifiers: ['x'] }), atom('c', 1, { modifiers: ['y'] })];
    const forward = deriveVariants(atoms);
    const backward = deriveVariants([...atoms].reverse());
    expect(forward).toEqual(backward);
    expect(forward.flatMap((v) => v.atoms.map((a) => a.id)).sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('colourName', () => {
  it.each([
    ['fff', 'white'],
    ['000', 'black'],
    ['888', 'grey'],
    ['d34', 'red'],
    ['f80', 'orange'],
    ['2a4', 'green'],
    ['07f', 'blue'],
    ['000/2', 'translucent'],
    ['none', 'transparent'],
    ['url', 'image'],
  ])('%s is %s', (coarse, name) => {
    expect(colourName(coarse)).toBe(name);
  });
});

describe('variants in the analysis', () => {
  it('groups primary and danger buttons of one block into one component with two variants', () => {
    const button = (modifier: string, colour: string) =>
      el('button', {
        role: 'button',
        text: 'Go',
        classes: ['btn', `btn-${modifier}`],
        style: { backgroundColor: colour, borderRadius: '1-4' },
      });
    const page = el(
      'body',
      {},
      ...times(3, button('primary', 'rgb(0, 119, 255)')),
      ...times(2, button('danger', 'rgb(221, 51, 68)')),
    );
    const buttons = analyzeSnapshot(buildSnapshot(page)).components.filter((c) => c.tag === 'button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.variants.map((v) => [v.label, v.instanceCount])).toEqual([
      [DEFAULT_VARIANT_LABEL, 3],
      ['danger, red', 2],
    ]);
  });
});
