import type { Obstruction } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { captureAllShortfall, reportCaptureAll, type CaptureAllReport } from './capture-all-report';

const report = (
  total: number,
  unreachable: number,
  obstructions: Partial<Record<Obstruction, number>> = {},
): CaptureAllReport => ({
  total,
  unreachable,
  obstructions: { clipped: 0, covered: 0, invisible: 0, ...obstructions },
});

const SUMMARY = 'their instances were covered, clipped, too small or hidden.';

describe('reportCaptureAll', () => {
  it('counts what was in the way of the subjects left out', () => {
    const result = {
      unreachable: ['a', 'b', 'c'],
      obstructions: new Map<string, Obstruction>([
        ['a', 'covered'],
        ['b', 'covered'],
      ]),
    };
    expect(reportCaptureAll(10, result)).toEqual(report(10, 3, { covered: 2 }));
  });
});

describe('captureAllShortfall', () => {
  it('says nothing when it captured some or all of them: each placeholder says why on hover', () => {
    expect(captureAllShortfall(report(12, 0))).toBeNull();
    expect(captureAllShortfall(report(14, 6, { covered: 5 }))).toBeNull();
    expect(captureAllShortfall(report(0, 0))).toBeNull();
  });

  it('says to close the dialog when most of those left out were covered', () => {
    expect(captureAllShortfall(report(40, 40, { covered: 38, clipped: 2 }))).toBe(
      `Capture all could not capture any of the 40 missing thumbnails: ${SUMMARY} ` +
        'Most were covered by another element: if a dialog or banner covers the page, close it, then Capture all again.',
    );
  });

  it('says to scroll the box when most of those left out are inside one that scrolls on its own', () => {
    expect(captureAllShortfall(report(18, 18, { clipped: 13 }))).toBe(
      `Capture all could not capture any of the 18 missing thumbnails: ${SUMMARY} ` +
        'Most are inside a box that scrolls on its own, which Capture all does not scroll: scroll that box to them to capture them.',
    );
  });

  it('gives no advice when no one obstruction explains most of them', () => {
    expect(captureAllShortfall(report(18, 18, { covered: 5, clipped: 4 }))).toBe(
      `Capture all could not capture any of the 18 missing thumbnails: ${SUMMARY}`,
    );
  });
});
