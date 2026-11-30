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
    const pixelRatio = fc.constantFrom(0.5, 1, 1.25, 1.5, 2, 2.625, 3);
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

    it('a box inside the captured area loses no pixel: the crop covers all of it', () => {
      const fraction = fc.double({ min: 0, max: 1, noNaN: true });
      fc.assert(
        fc.property(
          pixelRatio,
          bitmap,
          fraction,
          fraction,
          fraction,
          fraction,
          (ratio, size, fx, fy, fw, fh) => {
            const area = capturedArea({ width: 1e5, height: 1e5, pixelRatio: ratio }, size);
            const left = fx * area.width;
            const top = fy * area.height;
            const inside = { left, top, width: fw * (area.width - left), height: fh * (area.height - top) };
            const crop = pixelCrop(inside, ratio, size);
            if (inside.width === 0 || inside.height === 0) return;
            expect(crop).not.toBeNull();
            if (!crop) return;
            expect(crop.x).toBeLessThanOrEqual(inside.left * ratio);
            expect(crop.y).toBeLessThanOrEqual(inside.top * ratio);
            expect(crop.x + crop.width).toBeGreaterThanOrEqual((inside.left + inside.width) * ratio - 1e-6);
            expect(crop.y + crop.height).toBeGreaterThanOrEqual((inside.top + inside.height) * ratio - 1e-6);
          },
        ),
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
