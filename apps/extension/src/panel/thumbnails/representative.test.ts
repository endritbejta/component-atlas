import type { FrameInstance } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { chooseRepresentative } from './representative';
import type { CaptureSubject } from './subjects';

const RULES = { minSidePx: 8 };
const VIEWPORT = { scrollX: 0, scrollY: 1000 };
const AREA = { width: 1280, height: 720 };

/** A subject whose candidates are nodes 1, 2, 3, … */
const subject = (count: number): CaptureSubject => ({
  key: 'variant',
  componentId: 'component',
  atoms: ['atom'],
  candidates: Array.from({ length: count }, (_, index) => ({ node: index + 1, atomId: 'atom' })),
});

/** An instance at document (x, y); in view unless `view: null`. */
const at = (
  x: number,
  y: number,
  width = 200,
  height = 100,
  view: FrameInstance['view'] = { positioning: 'flow', obstruction: null },
): FrameInstance => ({ rect: [x, y, width, height], view });

const choose = (instances: (FrameInstance | null)[], area = AREA) =>
  chooseRepresentative(
    subject(instances.length),
    new Map(instances.map((instance, index) => [index + 1, instance])),
    VIEWPORT,
    area,
    RULES,
  );

describe('chooseRepresentative', () => {
  it('takes the first instance, in document order, that is wholly in view and unobstructed', () => {
    const choice = choose([at(0, 200, 200, 100, null), at(10, 1100), at(300, 1100)]);
    expect(choice).toEqual({
      kind: 'capture',
      candidate: { node: 2, atomId: 'atom' },
      box: { left: 10, top: 100, width: 200, height: 100 },
      partial: false,
    });
  });

  it('skips instances that are clipped, covered or invisible, or cut by the edge of the view', () => {
    const choice = choose([
      at(0, 1100, 200, 100, { positioning: 'flow', obstruction: 'clipped' }),
      at(0, 1200, 200, 100, { positioning: 'sticky', obstruction: 'covered' }),
      at(0, 1300, 200, 100, { positioning: 'flow', obstruction: 'invisible' }),
      at(0, 1650, 200, 100), // its bottom is below the view
      at(500, 1300),
    ]);
    expect(choice).toMatchObject({ kind: 'capture', candidate: { node: 5 } });
  });

  it('measures against the captured area, which may be smaller than the viewport', () => {
    expect(choose([at(900, 1100)], { width: 1028, height: 628 })).toEqual({ kind: 'wait' });
    expect(choose([at(800, 1100)], { width: 1028, height: 628 })).toMatchObject({ kind: 'capture' });
  });

  it('waits while every instance that could fit is out of view', () => {
    expect(choose([at(0, 3000), at(0, 4000)])).toEqual({ kind: 'wait' });
  });

  it('takes the in-view part of an instance larger than the view, but only when none could fit', () => {
    const tall = at(0, 900, 1280, 2000); // from 100 px above the view to far below it
    expect(choose([tall])).toEqual({
      kind: 'capture',
      candidate: { node: 1, atomId: 'atom' },
      box: { left: 0, top: 0, width: 1280, height: 720 },
      partial: true,
    });
    // A small sibling elsewhere could be captured whole once scrolled to: wait for it instead.
    expect(choose([tall, at(0, 5000)])).toEqual({ kind: 'wait' });
  });

  it('reports a subject none of whose instances is on the page, or all too small', () => {
    expect(choose([null, null])).toEqual({ kind: 'gone' });
    expect(choose([at(0, 1100, 4, 40), null, at(0, 1200, 300, 6)])).toEqual({ kind: 'unusable' });
  });

  it('accepts a box within a pixel of the area’s edge, as layout rounds sub-pixels', () => {
    expect(choose([at(-0.5, 999.6, 1280.4, 100)])).toMatchObject({ kind: 'capture', partial: false });
  });
});
