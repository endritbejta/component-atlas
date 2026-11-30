import type { CaptureViewport, DocumentRect } from '@component-atlas/schema';

/** An instance "Capture all" may scroll to, in document coordinates. */
export interface ScrollTarget {
  readonly key: string;
  readonly rect: DocumentRect;
}

export interface ScrollStop {
  /** The target this stop is for. */
  readonly key: string;
  readonly x: number;
  readonly y: number;
}

/**
 * Where "Capture all" scrolls next: to the target highest on the page (then
 * leftmost), placed `targetTopRatio` down the viewport, below a typical sticky
 * header, with less room above it when it is too tall for that, and with the
 * scroll offsets clamped to the document. Going top to bottom, each stop also
 * brings into view whatever lies below the target.
 */
export function nextStop(
  targets: readonly ScrollTarget[],
  viewport: CaptureViewport,
  targetTopRatio: number,
): ScrollStop | null {
  const [target] = [...targets].sort(
    (a, b) => a.rect[1] - b.rect[1] || a.rect[0] - b.rect[0] || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );
  if (!target) return null;
  const [left, top, width, height] = target.rect;
  const inViewX = left >= viewport.scrollX && left + width <= viewport.scrollX + viewport.width;
  return {
    key: target.key,
    x: inViewX
      ? viewport.scrollX
      : offsetFor(left, width, viewport.width, viewport.documentWidth, targetTopRatio),
    y: offsetFor(top, height, viewport.height, viewport.documentHeight, targetTopRatio),
  };
}

/** The scroll offset that puts a span `ratio` of the view in, or less when it would not fit, within the document. */
function offsetFor(
  start: number,
  length: number,
  view: number,
  documentLength: number,
  ratio: number,
): number {
  const margin = Math.min(view * ratio, Math.max(0, view - length));
  const max = Math.max(0, documentLength - view);
  return Math.min(max, Math.max(0, Math.round(start - margin)));
}
