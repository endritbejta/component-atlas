import { describe, expect, it } from 'vitest';
import { lshCandidatePairs, minHashSignature } from './minhash';

const SCHEME = { bands: 16, rows: 4, seed: 7 };
const seeds = Uint32Array.from({ length: 64 }, (_, i) => (i + 1) * 2654435761);

const range = (prefix: string, from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => `${prefix}${from + i}`);

describe('minHashSignature', () => {
  it('is the same for equal sets, whatever their order', () => {
    expect(minHashSignature(['a', 'b', 'c'], seeds)).toEqual(minHashSignature(['c', 'a', 'b'], seeds));
  });

  it('agrees on about a Jaccard share of its positions', () => {
    // Jaccard 50 / 150 = 1/3.
    const a = minHashSignature(range('s', 0, 100), seeds);
    const b = minHashSignature(range('s', 50, 150), seeds);
    const agree = a.filter((value, i) => value === b[i]).length / a.length;
    expect(agree).toBeGreaterThan(0.15);
    expect(agree).toBeLessThan(0.55);
  });
});

describe('lshCandidatePairs', () => {
  it('pairs identical and near-identical sets, never unrelated ones', () => {
    const card = range('card>', 0, 20);
    const pairs = lshCandidatePairs(
      [card, [...card], [...card.slice(0, 19), 'card>badge'], range('nav>', 0, 20)],
      SCHEME,
    );
    expect(pairs).toContainEqual([0, 1]);
    expect(pairs).toContainEqual([0, 2]);
    expect(pairs.some(([, b]) => b === 3)).toBe(false);
  });

  it('returns sorted, unique pairs with the lower index first', () => {
    const sets = Array.from({ length: 6 }, () => ['x', 'y']);
    const pairs = lshCandidatePairs(sets, SCHEME);
    expect(pairs).toHaveLength(15);
    expect(pairs.every(([a, b]) => a < b)).toBe(true);
    expect([...pairs].sort((x, y) => x[0] - y[0] || x[1] - y[1])).toEqual(pairs);
  });

  it('is deterministic for a fixed seed', () => {
    const sets = [range('a', 0, 8), range('a', 2, 10), range('a', 4, 12), range('b', 0, 8)];
    expect(lshCandidatePairs(sets, SCHEME)).toEqual(lshCandidatePairs(sets, SCHEME));
  });
});
