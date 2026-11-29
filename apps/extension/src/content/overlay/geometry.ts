import type { Positioning } from './positioning';

/**
 * Where overlay boxes go. The overlay has two layers: one that moves with the
 * document (absolutely positioned at the document origin) and one that stays
 * in the viewport (position: fixed). A box is placed relative to its layer,
 * so the browser keeps it aligned through window scrolling at no cost.
 */
export type LayerKind = 'document' | 'viewport';

/** A box in viewport coordinates, as getBoundingClientRect() returns it. */
export interface ViewportBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Each layer's top-left corner, in viewport coordinates, at the time of measuring. */
export interface LayerOrigins {
  readonly document: { readonly left: number; readonly top: number };
  readonly viewport: { readonly left: number; readonly top: number };
}

export interface Placement {
  layer: LayerKind;
  /** Offset from the layer's origin, in CSS px. */
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Fixed elements go in the viewport layer; everything else, sticky included, in the document layer. */
export const layerFor = (positioning: Positioning): LayerKind =>
  positioning === 'fixed' ? 'viewport' : 'document';

/**
 * Places a box over an element. Measuring relative to the layer's own origin
 * (rather than adding window.scrollX/Y) also absorbs whatever offsets the page
 * gives the overlay host, such as a margin on a positioned <html>.
 */
export function placeBox(rect: ViewportBox, positioning: Positioning, origins: LayerOrigins): Placement {
  const layer = layerFor(positioning);
  const origin = origins[layer];
  return {
    layer,
    x: rect.left - origin.left,
    y: rect.top - origin.top,
    width: rect.width,
    height: rect.height,
  };
}

/**
 * Whether a window scroll can move this element relative to its layer. Only a
 * sticky element does: flow content scrolls with the document layer, fixed
 * content stays with the viewport layer.
 */
export const movesOnWindowScroll = (positioning: Positioning): boolean => positioning === 'sticky';

/**
 * Whether scrolling `container` may move `element`: true for its descendants,
 * across shadow boundaries. A fixed descendant can escape the container's
 * scrolling, but telling exactly when needs every ancestor's containing-block
 * rules; re-measuring it anyway costs one rect read and is always correct.
 */
export function isInsideContainer(
  element: Element,
  container: Element,
  parentOf: (element: Element) => Element | null,
): boolean {
  for (let ancestor = parentOf(element); ancestor; ancestor = parentOf(ancestor)) {
    if (ancestor === container) return true;
  }
  return false;
}
