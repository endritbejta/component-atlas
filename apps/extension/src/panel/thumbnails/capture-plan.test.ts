import type { CaptureViewport } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { nextStop } from './capture-plan';

const VIEWPORT: CaptureViewport = {
  scrollX: 0,
  scrollY: 0,
  width: 1000,
  height: 800,
  pixelRatio: 1,
  documentWidth: 1000,
  documentHeight: 5000,
};

describe('nextStop', () => {
  it('goes to the target highest on the page, placing it a quarter down the view', () => {
    const stop = nextStop(
      [
        { key: 'b', rect: [0, 3000, 200, 100] },
        { key: 'a', rect: [0, 2000, 200, 100] },
      ],
      VIEWPORT,
      0.25,
    );
    expect(stop).toEqual({ key: 'a', x: 0, y: 1800 });
  });

  it('leaves less room above a tall target, none above one taller than the view', () => {
    expect(nextStop([{ key: 'a', rect: [0, 2000, 200, 700] }], VIEWPORT, 0.25)).toEqual({
      key: 'a',
      x: 0,
      y: 1900,
    });
    expect(nextStop([{ key: 'a', rect: [0, 2000, 200, 1200] }], VIEWPORT, 0.25)).toEqual({
      key: 'a',
      x: 0,
      y: 2000,
    });
  });

  it('keeps the offsets within the document', () => {
    expect(nextStop([{ key: 'top', rect: [0, 50, 200, 100] }], VIEWPORT, 0.25)?.y).toBe(0);
    expect(nextStop([{ key: 'end', rect: [0, 4900, 200, 100] }], VIEWPORT, 0.25)?.y).toBe(4200);
  });

  it('scrolls sideways only for a target out of view horizontally', () => {
    const wide = { ...VIEWPORT, documentWidth: 3000, scrollX: 100 };
    expect(nextStop([{ key: 'a', rect: [300, 2000, 200, 100] }], wide, 0.25)?.x).toBe(100);
    expect(nextStop([{ key: 'a', rect: [2500, 2000, 200, 100] }], wide, 0.25)?.x).toBe(2000);
  });

  it('breaks ties by left edge, then key, and has nothing to do without targets', () => {
    const stop = nextStop(
      [
        { key: 'z', rect: [400, 2000, 10, 10] },
        { key: 'y', rect: [100, 2000, 10, 10] },
        { key: 'x', rect: [100, 2000, 10, 10] },
      ],
      VIEWPORT,
      0.25,
    );
    expect(stop?.key).toBe('x');
    expect(nextStop([], VIEWPORT, 0.25)).toBeNull();
  });
});
