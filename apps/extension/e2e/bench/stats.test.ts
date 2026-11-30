import { describe, expect, it } from 'vitest';
import { EmptySampleError, median, percentile, summarise } from './stats';

describe('benchmark statistics', () => {
  it('takes the middle run of an odd count, whatever the order', () => {
    expect(median([900, 700, 1200, 650, 800])).toBe(800);
  });

  it('averages the middle two of an even count', () => {
    expect(median([1, 4, 2, 3])).toBe(2.5);
  });

  it('takes percentiles by nearest rank, so each is one of the runs', () => {
    const runs = [10, 20, 30, 40, 50];
    expect(percentile(runs, 95)).toBe(50); // ceil(0.95 * 5) = 5th
    expect(percentile(runs, 50)).toBe(30);
    expect(percentile(runs, 0)).toBe(10);
    expect(percentile(runs, 100)).toBe(50);
    const twenty = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(percentile(twenty, 95)).toBe(19);
  });

  it('summarises runs', () => {
    expect(summarise([5, 1, 3])).toEqual({ runs: 3, median: 3, p95: 5, min: 1, max: 5 });
  });

  it('refuses no samples and percentiles outside 0-100', () => {
    expect(() => median([])).toThrow(EmptySampleError);
    expect(() => summarise([])).toThrow(EmptySampleError);
    expect(() => percentile([1], 101)).toThrow(RangeError);
    expect(() => percentile([1], Number.NaN)).toThrow(RangeError);
  });
});
