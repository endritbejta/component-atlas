import type { NodeBox, Rect } from '../../shared/protocol';

const contains = ([x, y, w, h]: Rect, px: number, py: number): boolean =>
  px >= x && px <= x + w && py >= y && py <= y + h;

const inside = ([x, y, w, h]: Rect, [ox, oy, ow, oh]: Rect): boolean =>
  x >= ox && y >= oy && x + w <= ox + ow && y + h <= oy + oh;

/**
 * Boxes under a document point, smallest first: index 0 is what a click
 * picks, and widening (`[`) walks outwards through its ancestors' boxes.
 * `boxes` come largest first from the server.
 */
export function boxesAt(boxes: readonly NodeBox[], x: number, y: number): NodeBox[] {
  const hits: NodeBox[] = [];
  for (const box of boxes) if (box.rect[2] > 0 && box.rect[3] > 0 && contains(box.rect, x, y)) hits.push(box);
  return hits.reverse();
}

/** Same tag and same raw class list: "more like this one", read from the DOM rather than the engine. */
export const sameKind = (a: NodeBox, b: NodeBox): boolean =>
  a.tag === b.tag && a.classes.length === b.classes.length && a.classes.every((c, i) => b.classes[i] === c);

/**
 * Box-select: the boxes wholly inside `area`. With an anchor (the last box
 * clicked), only boxes of the same kind; without one, only the outermost
 * boxes, so a drag around three cards selects the cards and not their parts.
 */
export function selectInArea(boxes: readonly NodeBox[], area: Rect, anchor: NodeBox | null): NodeBox[] {
  const within = boxes.filter((box) => box.rect[2] > 0 && box.rect[3] > 0 && inside(box.rect, area));
  if (anchor) return within.filter((box) => sameKind(box, anchor));
  // Largest first, so a box is kept only if no kept box already encloses it.
  const kept: NodeBox[] = [];
  for (const box of within) if (!kept.some((outer) => inside(box.rect, outer.rect))) kept.push(box);
  return kept;
}

/** A rectangle from two corner points, in either order. */
export function areaBetween(ax: number, ay: number, bx: number, by: number): Rect {
  return [Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)];
}
