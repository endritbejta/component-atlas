import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { averageLinkage } from './average-linkage';
import { Heap } from './heap';

describe('Heap', () => {
  it('pops in order under its comparator', () => {
    fc.assert(
      fc.property(fc.array(fc.integer()), (values) => {
        const heap = new Heap<number>((a, b) => a < b);
        for (const value of values) heap.push(value);
        const popped: number[] = [];
        for (let next = heap.pop(); next !== undefined; next = heap.pop()) popped.push(next);
        expect(popped).toEqual([...values].sort((a, b) => a - b));
        expect(heap.size).toBe(0);
      }),
    );
  });
});

describe('averageLinkage', () => {
  it('merges pairs at or above the threshold and leaves the rest alone', () => {
    const clusters = averageLinkage(
      [1, 1, 1, 1],
      [
        { a: 0, b: 1, similarity: 0.9 },
        { a: 2, b: 3, similarity: 0.7 },
      ],
      0.75,
    );
    expect(clusters).toEqual([[0, 1], [2], [3]]);
  });

  it('does not chain: A ≈ B and B ≈ C do not merge C when A and C are unrelated', () => {
    const edges = [
      { a: 0, b: 1, similarity: 0.95 },
      { a: 1, b: 2, similarity: 0.8 },
    ];
    // {A, B} to C averages (0 + 0.8) / 2 = 0.4: below 0.75.
    expect(averageLinkage([1, 1, 1], edges, 0.75)).toEqual([[0, 1], [2]]);
  });

  it('merges a third item when it resembles the whole cluster', () => {
    const edges = [
      { a: 0, b: 1, similarity: 0.95 },
      { a: 1, b: 2, similarity: 0.8 },
      { a: 0, b: 2, similarity: 0.8 },
    ];
    expect(averageLinkage([1, 1, 1], edges, 0.75)).toEqual([[0, 1, 2]]);
  });

  it('weights the average by instance count', () => {
    // C is close to the 1-instance B and far from the 20-instance A: (20·0 + 1·0.9) / 21 < 0.75.
    const edges = [
      { a: 0, b: 1, similarity: 0.9 },
      { a: 1, b: 2, similarity: 0.9 },
      { a: 0, b: 2, similarity: 0.3 },
    ];
    expect(averageLinkage([20, 1, 1], edges, 0.75)).toEqual([[0, 1], [2]]);
    // With equal weights the average is (0.3 + 0.9) / 2 = 0.6: still apart.
    expect(averageLinkage([1, 1, 1], edges, 0.55)).toEqual([[0, 1, 2]]);
  });

  it('merges the most similar pair first, ties by the lower ids', () => {
    const edges = [
      { a: 2, b: 3, similarity: 0.9 },
      { a: 0, b: 1, similarity: 0.9 },
      { a: 1, b: 2, similarity: 0.8 },
    ];
    expect(averageLinkage([1, 1, 1, 1], edges, 0.85)).toEqual([
      [0, 1],
      [2, 3],
    ]);
  });

  it('keeps every item a singleton at threshold 1 when no pair is identical', () => {
    expect(averageLinkage([1, 1], [{ a: 0, b: 1, similarity: 0.999 }], 1)).toEqual([[0], [1]]);
  });

  it('rejects edges out of range and non-positive weights', () => {
    expect(() => averageLinkage([1], [{ a: 0, b: 1, similarity: 1 }], 0.5)).toThrow(RangeError);
    expect(() => averageLinkage([0, 1], [], 0.5)).toThrow(RangeError);
  });

  it('puts every item in exactly one cluster', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 12 }).chain((n) =>
          fc.tuple(
            fc.array(fc.integer({ min: 1, max: 30 }), { minLength: n, maxLength: n }),
            fc.array(
              fc.record({
                a: fc.integer({ min: 0, max: n - 1 }),
                b: fc.integer({ min: 0, max: n - 1 }),
                similarity: fc.double({ min: 0, max: 1, noNaN: true }),
              }),
            ),
            fc.double({ min: 0, max: 1, noNaN: true }),
          ),
        ),
        ([weights, edges, threshold]) => {
          const items = averageLinkage(weights, edges, threshold).flat();
          expect([...items].sort((a, b) => a - b)).toEqual(weights.map((_, i) => i));
        },
      ),
    );
  });
});
