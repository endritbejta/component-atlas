import type { StyleVector } from '@component-atlas/schema';
import {
  aspectStep,
  backgroundImageKind,
  cursorKind,
  displayToken,
  firstFontFamily,
  fontWeightHundreds,
  hasBoxShadow,
  lineHeightRatio,
  parsePx,
  radiusBucket,
  resolveRadius,
  roundOpacity,
  roundSpacing,
  widthRelation,
} from './quantise';

type Quad = [number, number, number, number];

const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const sideProperties = (pattern: (side: string) => string) => SIDES.map(pattern);
const PADDING = sideProperties((side) => `padding-${side}`);
const BORDER_WIDTH = sideProperties((side) => `border-${side}-width`);
const BORDER_STYLE = sideProperties((side) => `border-${side}-style`);
const RADIUS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map(
  (corner) => `border-${corner}-radius`,
);

const quad = (
  style: CSSStyleDeclaration,
  properties: readonly string[],
  round: (px: number) => number,
): Quad => {
  const [top = 0, right = 0, bottom = 0, left = 0] = properties.map((name) =>
    round(parsePx(style.getPropertyValue(name))),
  );
  return [top, right, bottom, left];
};

/**
 * Reads and quantises the style vector of one element.
 *
 * @param width, height the element's border box, already measured in pass 1
 * @param parentContentWidth width of the parent's content box, 0 if unknown
 */
export function readStyleVector(
  style: CSSStyleDeclaration,
  width: number,
  height: number,
  parentContentWidth: number,
): StyleVector {
  const fontSize = parsePx(style.fontSize);
  const radius = Math.max(
    ...RADIUS.map((name) => resolveRadius(style.getPropertyValue(name), width, height)),
  );
  const borderStyle =
    BORDER_STYLE.map((name) => style.getPropertyValue(name)).find((value) => value !== 'none') ?? 'none';

  return {
    display: displayToken(style.display, style.flexDirection),
    position: style.position,
    gap: [roundSpacing(parsePx(style.rowGap)), roundSpacing(parsePx(style.columnGap))],
    padding: quad(style, PADDING, roundSpacing),
    borderWidth: quad(style, BORDER_WIDTH, Math.round),
    borderStyle,
    borderRadius: radiusBucket(radius, width, height),
    boxShadow: hasBoxShadow(style.boxShadow),
    backgroundColor: style.backgroundColor,
    backgroundImage: backgroundImageKind(style.backgroundImage),
    color: style.color,
    opacity: roundOpacity(style.opacity),
    fontFamily: firstFontFamily(style.fontFamily),
    fontSize: Math.round(fontSize * 10) / 10,
    fontWeight: fontWeightHundreds(style.fontWeight),
    lineHeight: lineHeightRatio(style.lineHeight, fontSize),
    textTransform: style.textTransform,
    textAlign: style.textAlign,
    cursor: cursorKind(style.cursor),
    width: widthRelation(width, parentContentWidth),
    aspect: aspectStep(width, height),
  };
}

/**
 * Content-box width of the nearest ancestor with a block box. Inline and
 * display: contents ancestors report clientWidth 0 and are skipped.
 */
export function containingContentWidth(element: Element, view: Window): number {
  for (let box = layoutParent(element); box; box = layoutParent(box)) {
    if (box.clientWidth === 0) continue;
    const style = view.getComputedStyle(box);
    return box.clientWidth - parsePx(style.paddingLeft) - parsePx(style.paddingRight);
  }
  return 0;
}

/** The parent element, crossing from a shadow tree's top level to its host. */
const layoutParent = (element: Element): Element | null => {
  if (element.parentElement) return element.parentElement;
  const root = element.parentNode;
  return root && 'host' in root ? (root as ShadowRoot).host : null;
};
