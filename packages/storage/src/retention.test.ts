import { describe, expect, it } from 'vitest';
import { planEviction, type RetainedScan } from './retention';

const scan = (id: string, pageKey: string, scannedAt: number, bytes = 10): RetainedScan => ({
  id,
  pageKey,
  scannedAt,
  bytes,
});
const ids = (scans: readonly RetainedScan[]) => scans.map(({ id }) => id);

describe('planEviction', () => {
  it('keeps the latest N scans of each page and evicts the rest, oldest first', () => {
    const scans = [scan('a1', 'a', 1), scan('a2', 'a', 2), scan('a3', 'a', 3), scan('b1', 'b', 1)];
    expect(ids(planEviction(scans, { maxScansPerPage: 2, maxTotalBytes: 1e9 }, 'a3'))).toEqual(['a1']);
  });

  it('evicts the oldest scans of any page until the total fits', () => {
    const scans = [scan('a1', 'a', 1, 40), scan('b1', 'b', 2, 40), scan('a2', 'a', 3, 40)];
    expect(ids(planEviction(scans, { maxScansPerPage: 20, maxTotalBytes: 80 }, 'a2'))).toEqual(['a1']);
    expect(ids(planEviction(scans, { maxScansPerPage: 20, maxTotalBytes: 40 }, 'a2'))).toEqual(['a1', 'b1']);
  });

  it('never evicts the scan just saved, even when it is the oldest', () => {
    const scans = [scan('old', 'a', 1, 50), scan('new', 'a', 2, 50)];
    expect(ids(planEviction(scans, { maxScansPerPage: 1, maxTotalBytes: 60 }, 'old'))).toEqual(['new']);
  });

  it('breaks ties of the same millisecond by id, so it is deterministic', () => {
    const scans = [scan('y', 'a', 5), scan('x', 'a', 5), scan('z', 'a', 5)];
    expect(ids(planEviction(scans, { maxScansPerPage: 1, maxTotalBytes: 1e9 }, 'z'))).toEqual(['x', 'y']);
    expect(ids(planEviction([...scans].reverse(), { maxScansPerPage: 1, maxTotalBytes: 1e9 }, 'z'))).toEqual([
      'x',
      'y',
    ]);
  });
});
