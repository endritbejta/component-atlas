import type { Positioning } from '@component-atlas/schema';

/**
 * How an element moves when the window scrolls, which decides how its overlay
 * box is kept aligned:
 * - `flow`: moves with the document. Its box sits in document coordinates and
 *   needs no work on window scroll.
 * - `sticky`: moves with the document until it sticks, then stays put. It must
 *   be re-measured on window scroll.
 * - `fixed`: stays put in the viewport. Its box sits in a fixed layer, in
 *   viewport coordinates, and also needs no work on window scroll.
 *
 * Scrolling an inner container is handled separately: it moves only that
 * container's descendants, whatever their positioning.
 */
export type { Positioning } from '@component-atlas/schema';

/** The computed-style facts the classification reads. */
export interface PositionFacts {
  position: string;
  /** A transform, filter, containment and the like make an element the containing block of fixed descendants. */
  containsFixed: boolean;
}

export type ParentOf = (element: Element) => Element | null;

/** The parent element, or the shadow host for the top level of a shadow tree: the tree layout follows. */
export const composedParent: ParentOf = (element) => {
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
};

/** Reads PositionFacts from the computed style. */
export function computedPositionFacts(element: Element): PositionFacts {
  const style = getComputedStyle(element);
  return { position: style.position, containsFixed: containsFixedDescendants(style) };
}

/**
 * Whether these styles make the element the containing block for its fixed
 * descendants (CSS Transforms, Filter Effects, Containment, will-change): a
 * `position: fixed` inside it then scrolls with it instead of the viewport.
 */
export function containsFixedDescendants(style: CSSStyleDeclaration): boolean {
  const contain = style.contain;
  const willChange = style.willChange;
  return (
    style.transform !== 'none' ||
    style.perspective !== 'none' ||
    style.filter !== 'none' ||
    style.backdropFilter !== 'none' ||
    /\b(paint|layout|strict|content)\b/.test(contain) ||
    /\b(transform|perspective|filter)\b/.test(willChange) ||
    (style.containerType !== '' && style.containerType !== 'normal')
  );
}

/**
 * Builds a classifier for one measuring pass. Results are memoised per
 * element, so classifying 500 siblings reads each shared ancestor's style
 * once. Create a new one whenever styles may have changed.
 */
export function createPositioningResolver(
  factsOf: (element: Element) => PositionFacts = computedPositionFacts,
  parentOf: ParentOf = composedParent,
): (element: Element) => Positioning {
  const memo = new Map<Element, Positioning>();
  const facts = new Map<Element, PositionFacts>();
  const factsFor = (element: Element) => {
    let known = facts.get(element);
    if (!known) facts.set(element, (known = factsOf(element)));
    return known;
  };

  /** The positioning of whatever a fixed element below `start` is fixed to. */
  const fixedFrame = (start: Element | null): Positioning => {
    for (let ancestor = start; ancestor; ancestor = parentOf(ancestor)) {
      if (factsFor(ancestor).containsFixed) return classify(ancestor);
    }
    return 'fixed';
  };

  const classify = (element: Element): Positioning => {
    const known = memo.get(element);
    if (known) return known;
    const { position } = factsFor(element);
    const parent = parentOf(element);
    let result: Positioning;
    if (position === 'fixed') {
      result = fixedFrame(parent);
    } else {
      const inherited = parent ? classify(parent) : 'flow';
      // A sticky element inside a fixed one sticks to a frame that never scrolls with the window.
      result = position === 'sticky' && inherited !== 'fixed' ? 'sticky' : inherited;
    }
    memo.set(element, result);
    return result;
  };
  return classify;
}
