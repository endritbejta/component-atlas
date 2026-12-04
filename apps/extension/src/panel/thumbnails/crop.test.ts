import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { capturedArea, fitWithin, pixelCrop, toViewportBox } from './crop';

describe('crop maths', () => {
  it('turns document rects into viewport boxes with the scroll offsets of the frame', () => {
    expect(toViewportBox([100, 1500, 200, 80], { scrollX: 40, scrollY: 1200 })).toEqual({
      left: 60,
      top: 300,
      width: 200,
      height: 80,
    });
  });

  it('scales by the device pixel ratio, rounding outwards so no edge is lost', () => {
    const bitmap = { width: 2560, height: 1600 };
    expect(pixelCrop({ left: 10, top: 20, width: 100, height: 50 }, 2, bitmap)).toEqual({
      x: 20,
      y: 40,
      width: 200,
      height: 100,
    });
    // 1.5x (browser zoom 150%): fractional device pixels grow to whole ones.
    expect(pixelCrop({ left: 10.3, top: 0.5, width: 20, height: 10 }, 1.5, bitmap)).toEqual({
      x: 15,
      y: 0,
      width: 31,
      height: 16,
    });
  });

  it('cuts a box that is partly outside the bitmap, and gives nothing for one wholly outside', () => {
    const bitmap = { width: 1000, height: 600 };
    expect(pixelCrop({ left: -30, top: 550, width: 100, height: 100 }, 1, bitmap)).toEqual({
      x: 0,
      y: 550,
      width: 70,
      height: 50,
    });
    expect(pixelCrop({ left: 1200, top: 10, width: 50, height: 50 }, 1, bitmap)).toBeNull();
    expect(pixelCrop({ left: 10, top: 10, width: 0, height: 50 }, 1, bitmap)).toBeNull();
  });

  // Regression: the property below used to build boxes from fractions of the
  // area, and failed about one run in 15 on cases like this one. Its height is
  // the smallest double and it sits an ulp above the edge, so in floating point
  // it ends where it starts, and top × 3 rounds up to the bitmap's height.
  it('gives nothing for a box with no extent in floating point, and a pixel for a real one at the edge', () => {
    const bitmap = { width: 1, height: 4385 };
    const top = 0.9999999999999998 * (4385 / 3);
    const height = 5e-324;
    expect(top + height).toBe(top);
    expect(pixelCrop({ left: 0, top, width: 1 / 3, height }, 3, bitmap)).toBeNull();
    // One layout unit (1/64 px) tall, ending on the same edge: the last row.
    expect(pixelCrop({ left: 0, top: 4385 / 3 - 1 / 64, width: 1 / 3, height: 1 / 64 }, 3, bitmap)).toEqual({
      x: 0,
      y: 4384,
      width: 1,
      height: 1,
    });
  });

  it('takes the captured area as the viewport, or the part of it a smaller bitmap shows', () => {
    expect(capturedArea({ width: 1280, height: 720, pixelRatio: 2 }, { width: 2560, height: 1440 })).toEqual({
      width: 1280,
      height: 720,
    });
    // A headless browser emulating a viewport larger than its window clips the capture.
    expect(capturedArea({ width: 1280, height: 720, pixelRatio: 1 }, { width: 1028, height: 628 })).toEqual({
      width: 1028,
      height: 628,
    });
  });

  it('fits a crop within the maximum side without enlarging it', () => {
    expect(fitWithin({ width: 640, height: 320 }, 320)).toEqual({ width: 320, height: 160 });
    expect(fitWithin({ width: 100, height: 400 }, 320)).toEqual({ width: 80, height: 320 });
    expect(fitWithin({ width: 120, height: 40 }, 320)).toEqual({ width: 120, height: 40 });
    expect(fitWithin({ width: 5000, height: 3 }, 320)).toEqual({ width: 320, height: 1 });
  });

  describe('properties', () => {
    const coordinate = fc.double({ min: -5000, max: 5000, noNaN: true });
    const length = fc.double({ min: 0, max: 5000, noNaN: true });
    const box = fc.record({ left: coordinate, top: coordinate, width: length, height: length });
    // Device pixel ratios, browser zoom included: 0.9 and 1.1 are not exact in binary.
    const pixelRatio = fc.constantFrom(0.5, 0.9, 1, 1.1, 1.25, 1.5, 2, 2.625, 3);
    const bitmap = fc.record({
      width: fc.integer({ min: 1, max: 6000 }),
      height: fc.integer({ min: 1, max: 6000 }),
    });

    it('every crop is a non-empty rect of whole pixels within the captured bitmap', () => {
      fc.assert(
        fc.property(box, pixelRatio, bitmap, (viewportBox, ratio, size) => {
          const crop = pixelCrop(viewportBox, ratio, size);
          if (crop === null) return;
          expect(Number.isInteger(crop.x) && Number.isInteger(crop.y)).toBe(true);
          expect(Number.isInteger(crop.width) && Number.isInteger(crop.height)).toBe(true);
          expect(crop.x).toBeGreaterThanOrEqual(0);
          expect(crop.y).toBeGreaterThanOrEqual(0);
          expect(crop.width).toBeGreaterThan(0);
          expect(crop.height).toBeGreaterThan(0);
          expect(crop.x + crop.width).toBeLessThanOrEqual(size.width);
          expect(crop.y + crop.height).toBeLessThanOrEqual(size.height);
        }),
      );
    });

    /**
     * Chrome lays boxes out in LayoutUnits of 1/64 CSS px, so the rects the
     * crop gets are whole multiples of it (and at least `minSidePx` wide).
     * Fractions of the area would also give boxes of a denormal size an ulp
     * from its edge, so thin that `top + height === top`: boxes with no extent
     * at all, which rightly have no pixels (see the regression test below).
     */
    const LAYOUT_UNIT = 1 / 64;
    /** A start and a length of at least one layout unit, both within `extent`. */
    const span = (extent: number) => {
      const units = Math.floor(extent / LAYOUT_UNIT);
      return fc
        .integer({ min: 0, max: units - 1 })
        .chain((start) =>
          fc
            .integer({ min: 1, max: units - start })
            .map((length) => ({ start: start * LAYOUT_UNIT, length: length * LAYOUT_UNIT })),
        );
    };
    const insideCapturedArea = fc.tuple(pixelRatio, bitmap).chain(([ratio, size]) => {
      const area = capturedArea({ width: 1e5, height: 1e5, pixelRatio: ratio }, size);
      return fc.record({
        ratio: fc.constant(ratio),
        size: fc.constant(size),
        x: span(area.width),
        y: span(area.height),
      });
    });

    it('a box inside the captured area loses no pixel: the crop covers all of it', () => {
      fc.assert(
        fc.property(insideCapturedArea, ({ ratio, size, x, y }) => {
          const inside = { left: x.start, top: y.start, width: x.length, height: y.length };
          const crop = pixelCrop(inside, ratio, size);
          expect(crop).not.toBeNull();
          if (!crop) return;
          expect(crop.x).toBeLessThanOrEqual(inside.left * ratio);
          expect(crop.y).toBeLessThanOrEqual(inside.top * ratio);
          expect(crop.x + crop.width).toBeGreaterThanOrEqual((inside.left + inside.width) * ratio - 1e-6);
          expect(crop.y + crop.height).toBeGreaterThanOrEqual((inside.top + inside.height) * ratio - 1e-6);
        }),
      );
    });

    it('fitted sizes stay within the maximum and keep the aspect ratio', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 8000 }),
          fc.integer({ min: 1, max: 8000 }),
          fc.integer({ min: 16, max: 640 }),
          (width, height, max) => {
            const fitted = fitWithin({ width, height }, max);
            expect(Math.max(fitted.width, fitted.height)).toBeLessThanOrEqual(Math.max(max, 1));
            expect(fitted.width).toBeLessThanOrEqual(width);
            expect(fitted.height).toBeLessThanOrEqual(height);
            if (Math.min(fitted.width, fitted.height) > 20)
              expect(Math.abs(fitted.width / fitted.height - width / height)).toBeLessThan(
                0.1 * (width / height),
              );
          },
        ),
      );
    });
  });
});
