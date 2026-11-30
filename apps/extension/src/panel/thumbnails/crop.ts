import type { DocumentRect } from '@component-atlas/schema';

/** A box in viewport coordinates, CSS px. */
export interface ViewportBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** A box in the captured bitmap, in whole device pixels. */
export interface PixelRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A document rect where it was on screen, given the scroll offsets at the time. */
export const toViewportBox = (
  [x, y, width, height]: DocumentRect,
  scroll: { readonly scrollX: number; readonly scrollY: number },
): ViewportBox => ({ left: x - scroll.scrollX, top: y - scroll.scrollY, width, height });

/**
 * The part of the viewport, from its top-left corner and in CSS px, that the
 * bitmap shows. Normally the whole viewport (the bitmap is the viewport at
 * the device pixel ratio), but an emulated viewport larger than the window,
 * as in headless test browsers, is clipped in the capture, never scaled.
 */
export function capturedArea(viewport: Size & { readonly pixelRatio: number }, bitmap: Size): Size {
  return {
    width: Math.min(viewport.width, bitmap.width / viewport.pixelRatio),
    height: Math.min(viewport.height, bitmap.height / viewport.pixelRatio),
  };
}

/**
 * The device pixels of `box` in the bitmap, rounded outwards so no edge of the
 * instance is lost, and cut to the bitmap. Null when nothing of it is in the bitmap.
 */
export function pixelCrop(box: ViewportBox, pixelRatio: number, bitmap: Size): PixelRect | null {
  const left = clamp(Math.floor(box.left * pixelRatio), 0, bitmap.width);
  const top = clamp(Math.floor(box.top * pixelRatio), 0, bitmap.height);
  const right = clamp(Math.ceil((box.left + box.width) * pixelRatio), 0, bitmap.width);
  const bottom = clamp(Math.ceil((box.top + box.height) * pixelRatio), 0, bitmap.height);
  if (right <= left || bottom <= top) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The size to encode a crop at: at most `maxSide` on its longer side, never enlarged, at least 1 px. */
export function fitWithin({ width, height }: Size, maxSide: number): Size {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
