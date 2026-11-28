import { describe, expect, it } from 'vitest';
import { parseColour } from './colour';
import { coarseColour } from './style-facts';

describe('parseColour', () => {
  it.each([
    ['rgb(255, 0, 0)', { r: 1, g: 0, b: 0, a: 1 }],
    ['rgba(0, 0, 0, 0.5)', { r: 0, g: 0, b: 0, a: 0.5 }],
    ['rgb(0 128 255 / 25%)', { r: 0, g: 128 / 255, b: 1, a: 0.25 }],
    ['color(srgb 1 0.5 0)', { r: 1, g: 0.5, b: 0, a: 1 }],
    ['transparent', { r: 0, g: 0, b: 0, a: 0 }],
  ])('reads %s', (css, expected) => {
    const colour = parseColour(css);
    expect(colour).not.toBeNull();
    for (const channel of ['r', 'g', 'b', 'a'] as const)
      expect(colour?.[channel]).toBeCloseTo(expected[channel], 3);
  });

  it.each([
    ['lab(100 0 0)', 'white'],
    ['lab(0 0 0)', 'black'],
    ['oklch(1 0 none)', 'white'],
    ['oklab(0 0 0)', 'black'],
  ])('converts %s to %s', (css, name) => {
    const expected = name === 'white' ? 1 : 0;
    const colour = parseColour(css);
    expect(colour?.r).toBeCloseTo(expected, 2);
    expect(colour?.g).toBeCloseTo(expected, 2);
    expect(colour?.b).toBeCloseTo(expected, 2);
  });

  it('agrees with rgb() on the same colour written in oklch()', () => {
    // Tailwind's blue-600, as Chrome computes it in both notations.
    const fromOklch = parseColour('oklch(0.546 0.245 262.881)');
    const fromRgb = parseColour('rgb(21, 93, 252)');
    expect(fromOklch?.r).toBeCloseTo(fromRgb?.r ?? -1, 1);
    expect(fromOklch?.g).toBeCloseTo(fromRgb?.g ?? -1, 1);
    expect(fromOklch?.b).toBeCloseTo(fromRgb?.b ?? -1, 1);
  });

  it.each(['color(display-p3 1 0 0)', 'hsl(0 100% 50%)', 'currentcolor', ''])(
    'returns null for %j',
    (css) => {
      expect(parseColour(css)).toBeNull();
    },
  );
});

describe('coarseColour', () => {
  it.each([
    ['rgb(255, 255, 255)', 'fff'],
    ['rgb(51, 51, 51)', '333'],
    ['rgb(52, 50, 49)', '333'], // near-identical shades agree
    ['rgba(0, 0, 0, 0)', 'none'],
    ['rgba(0, 0, 0, 0.5)', '000/5'],
    ['lab(100 0 0)', 'fff'],
    ['color(display-p3 1 0 0)', 'color(display-p3_1_0_0)'], // unparseable: kept whole
  ])('%s → %s', (css, coarse) => {
    expect(coarseColour(css)).toBe(coarse);
  });
});
