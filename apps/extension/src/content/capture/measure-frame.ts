import type { CaptureFrame, CaptureViewport, FrameInstance, Obstruction } from '@component-atlas/schema';
import { composedParent, createPositioningResolver, type Positioning } from '../overlay/positioning';
import type { ElementRegistry } from '../registry/element-registry';

/** Sub-pixel layout rounding: an edge this close to a clip edge is not cut by it. */
const EDGE_TOLERANCE_PX = 1;

/**
 * Where an instance is hit-tested for elements painted over it: its centre
 * and four points inside its corners, as fractions of its visible box.
 */
const COVER_SAMPLES: readonly (readonly [number, number])[] = [
  [0.5, 0.5],
  [0.15, 0.15],
  [0.85, 0.15],
  [0.15, 0.85],
  [0.85, 0.85],
];

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Measures `nodes` for a capture: every instance's document rect, and for
 * those at least partly in the viewport, how they move on scroll and what, if
 * anything, keeps them from being captured as they look. Reads only: one
 * layout, however many nodes.
 */
export function measureFrame(registry: ElementRegistry, nodes: readonly number[]): CaptureFrame {
  const document = registry.document;
  const view = document.defaultView;
  if (!view) throw new Error('A capture needs a document with a window.');
  const viewport = measureViewport(view);
  const viewportBox: Box = { left: 0, top: 0, right: viewport.width, bottom: viewport.height };
  const positioningOf = createPositioningResolver();
  const clips = new ClipCache(view);

  const instances = nodes.map((id): FrameInstance | null => {
    const element = registry.resolve(id);
    if (!element) return null;
    const { left, top, width, height } = element.getBoundingClientRect();
    const rect: FrameInstance['rect'] = [left + viewport.scrollX, top + viewport.scrollY, width, height];
    const visible = intersect({ left, top, right: left + width, bottom: top + height }, viewportBox);
    if (!visible) return { rect, view: null };
    const positioning = positioningOf(element);
    return { rect, view: { positioning, obstruction: obstructionOf(element, visible, positioning, clips) } };
  });
  return { viewport, instances };
}

function measureViewport(view: Window): CaptureViewport {
  const root = view.document.documentElement;
  return {
    scrollX: view.scrollX,
    scrollY: view.scrollY,
    // clientWidth/Height leave the scrollbars out: what is left is what the page draws in.
    width: root.clientWidth,
    height: root.clientHeight,
    pixelRatio: view.devicePixelRatio,
    documentWidth: root.scrollWidth,
    documentHeight: root.scrollHeight,
  };
}

/** Cheapest check first: one style read, then an ancestor walk, then hit tests. */
function obstructionOf(
  element: Element,
  visible: Box,
  positioning: Positioning,
  clips: ClipCache,
): Obstruction | null {
  if (!element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return 'invisible';
  // A fixed element escapes its ancestors' overflow (short of a transformed one, which is rare enough to miss).
  if (positioning !== 'fixed' && clips.isClipped(element, visible)) return 'clipped';
  if (isCovered(element, visible)) return 'covered';
  return null;
}

/**
 * Ancestors' clip boxes, read once per frame however many instances share
 * them (a grid of 100 cards shares one scroll container).
 */
class ClipCache {
  readonly #boxes = new Map<Element, Box | null>();

  constructor(private readonly view: Window) {}

  /** Whether an ancestor's overflow cuts off part of `visible` (the instance's in-viewport box). */
  isClipped(element: Element, visible: Box): boolean {
    const { documentElement, body } = this.view.document;
    for (let ancestor = composedParent(element); ancestor; ancestor = composedParent(ancestor)) {
      // The root's and body's overflow scroll the viewport itself, which the viewport check covers.
      if (ancestor === documentElement || ancestor === body) break;
      const clip = this.#clipBox(ancestor);
      if (clip && !contains(clip, visible)) return true;
    }
    return false;
  }

  /** The padding box of an element that clips its overflow, in viewport coordinates; null if it clips nothing. */
  #clipBox(element: Element): Box | null {
    if (this.#boxes.has(element)) return this.#boxes.get(element) ?? null;
    const { overflowX, overflowY } = this.view.getComputedStyle(element);
    let box: Box | null = null;
    if (overflowX !== 'visible' || overflowY !== 'visible') {
      const outer = element.getBoundingClientRect();
      const left = outer.left + element.clientLeft;
      const top = outer.top + element.clientTop;
      box = {
        left: overflowX === 'visible' ? -Infinity : left,
        right: overflowX === 'visible' ? Infinity : left + element.clientWidth,
        top: overflowY === 'visible' ? -Infinity : top,
        bottom: overflowY === 'visible' ? Infinity : top + element.clientHeight,
      };
    }
    this.#boxes.set(element, box);
    return box;
  }
}

/**
 * Whether another element is painted over part of `element`: the topmost
 * element at a sample point must be the instance, inside it, or an ancestor
 * (a transparent part of it lets the hit fall through to what is behind). It
 * misses covers that take no pointer events, which `elementFromPoint` skips.
 */
function isCovered(element: Element, visible: Box): boolean {
  const root = element.getRootNode();
  const scope: DocumentOrShadowRoot = root instanceof ShadowRoot ? root : element.ownerDocument;
  const width = visible.right - visible.left;
  const height = visible.bottom - visible.top;
  return COVER_SAMPLES.some(([fx, fy]) => {
    const hit = scope.elementFromPoint(visible.left + fx * width, visible.top + fy * height);
    return (
      hit !== null &&
      hit !== element &&
      !isComposedAncestor(element, hit) &&
      !isComposedAncestor(hit, element)
    );
  });
}

/** Whether `ancestor` contains `node`, across shadow boundaries. */
function isComposedAncestor(ancestor: Element, node: Element): boolean {
  for (let current = composedParent(node); current; current = composedParent(current)) {
    if (current === ancestor) return true;
  }
  return false;
}

function intersect(a: Box, b: Box): Box | null {
  const box = {
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  };
  return box.right > box.left && box.bottom > box.top ? box : null;
}

const contains = (outer: Box, inner: Box): boolean =>
  inner.left >= outer.left - EDGE_TOLERANCE_PX &&
  inner.top >= outer.top - EDGE_TOLERANCE_PX &&
  inner.right <= outer.right + EDGE_TOLERANCE_PX &&
  inner.bottom <= outer.bottom + EDGE_TOLERANCE_PX;
