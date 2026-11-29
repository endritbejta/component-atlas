import type { NodeRecord } from '@component-atlas/schema';
import { isInteractive } from '../candidates/rules';
import { nodeFacts } from '../candidates/select';
import { BADGE_MAX_HEIGHT_PX, BADGE_MAX_TEXT_LENGTH, ICON_MAX_PX, RATING_MIN_ICONS } from '../config';
import { hasBorder, hasVisibleBackground, hasVisibleBox } from '../normalise/style-facts';
import type { LogicalTree } from '../tree/logical-tree';

/**
 * Why a candidate is reused on its own wherever it sits (plan §6.7: "buttons,
 * inputs, badges and styled links stay top-level"). The parts rule never
 * folds such a unit into the card it appears in once, and naming reads the
 * kind as evidence.
 *
 * - `control`: a button, input, tab or switch, or a link drawn as a box.
 * - `icon-control`: a control whose only content is one graphic (the vote
 *   arrow, a close ×), boxed or not: an unboxed icon link is just as
 *   reusable as a button, and naming calls both IconButton.
 * - `badge`: a small, rounded, painted box with a word or number: a status
 *   pill, a counter.
 * - `rating`: a run of identical icons with no text: stars.
 */
export type AtomicKind = 'control' | 'icon-control' | 'badge' | 'rating';

export function atomicKind(logical: LogicalTree, id: number): AtomicKind | null {
  const facts = nodeFacts(logical, id);
  const { node } = facts;
  if (isInteractive(facts)) {
    if (node.leaf !== 'input' && isIconOnly(logical, id)) return 'icon-control';
    return node.role !== 'link' || hasVisibleBox(node.style) ? 'control' : null;
  }
  if (isBadge(logical, id, node)) return 'badge';
  return isRating(logical, id, node) ? 'rating' : null;
}

/**
 * An image, an inline SVG, or a childless element with no text: an icon-font
 * glyph (`<i class="fa-star">`) or a background-image sprite.
 */
export function isGraphic(logical: LogicalTree, id: number): boolean {
  const node = logical.tree.nodes[id];
  if (!node) return false;
  if (node.leaf === 'img' || node.leaf === 'svg') return true;
  return node.leaf === null && node.text.kind === 'none' && logical.childrenOf(id).length === 0;
}

/** A graphic no bigger than an icon: the vote arrow, a star, not a product photo. */
export function isIcon(logical: LogicalTree, id: number): boolean {
  const node = logical.tree.nodes[id];
  return (
    node !== undefined && isGraphic(logical, id) && node.rect[2] <= ICON_MAX_PX && node.rect[3] <= ICON_MAX_PX
  );
}

/** No text of its own and, down a chain of single children, one icon (or itself one). */
function isIconOnly(logical: LogicalTree, id: number): boolean {
  let at = id;
  for (;;) {
    const node = logical.tree.nodes[at];
    if (node?.text.kind !== 'none') return false;
    const children = logical.childrenOf(at);
    // Only the control itself can be childless here: a textless, childless child is a graphic, caught below.
    if (children.length === 0) return node.rect[2] <= ICON_MAX_PX && node.rect[3] <= ICON_MAX_PX;
    if (children.length > 1) return false;
    const [only] = children;
    if (only === undefined) return false;
    if (isGraphic(logical, only)) return isIcon(logical, only);
    at = only;
  }
}

function isBadge(logical: LogicalTree, id: number, node: NodeRecord): boolean {
  const style = node.style;
  if (!style || style.borderRadius === '0') return false;
  if (!hasVisibleBackground(style) && !hasBorder(style)) return false;
  if (node.rect[3] > BADGE_MAX_HEIGHT_PX) return false;
  if (node.text.kind === 'none' || node.text.len > BADGE_MAX_TEXT_LENGTH) return false;
  return logical.childrenOf(id).every((child) => isGraphic(logical, child));
}

function isRating(logical: LogicalTree, id: number, node: NodeRecord): boolean {
  if (node.text.kind !== 'none' && node.text.kind !== 'number') return false;
  const children = logical.childrenOf(id);
  if (children.length < RATING_MIN_ICONS) return false;
  const tags = new Set(children.map((child) => logical.tree.nodes[child]?.tag));
  return tags.size === 1 && children.every((child) => isIcon(logical, child));
}
