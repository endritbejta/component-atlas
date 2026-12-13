import type { NodeRecord } from '@component-atlas/schema';
import { isDrawnControl, isIndicatorDot, isInteractive, isPointerStart } from '../candidates/rules';
import { nodeFacts } from '../candidates/select';
import { isGraphic, isIcon } from '../candidates/graphics';
import { BADGE_MAX_HEIGHT_PX, BADGE_MAX_TEXT_LENGTH, ICON_MAX_PX, RATING_MIN_ICONS } from '../config';
import { hasBorder, hasVisibleBackground, hasVisibleBox, isPainted } from '../normalise/style-facts';
import type { LogicalTree } from '../tree/logical-tree';
import { declaredKind } from './declared-kind';

/**
 * Why a candidate is reused on its own wherever it sits (plan §6.7: "buttons,
 * inputs, badges and styled links stay top-level"). The parts rule never
 * folds such a unit into the card it appears in once, and naming reads the
 * kind as evidence.
 *
 * - `control`: a button, input, tab or switch, or a link drawn as a box.
 * - `icon-control`: a control whose only content is one graphic (the vote
 *   arrow, a close ×), boxed or not: an unboxed icon link is just as
 *   reusable as a button, and naming calls both IconButton. Also a boxed
 *   icon where the pointer cursor starts, with no role: a custom checkbox
 *   or icon toggle drawn as a `span`; and an empty one drawn in CSS
 *   (`isDrawnControl`).
 * - `badge`: a small, rounded, painted box with a word or number, in its own
 *   text or in a label inside it: a status pill, a counter, a chip. Also an
 *   indicator dot (`isIndicatorDot`), whose colour is its word.
 * - `rating`: a run of identical icons with no text: stars.
 *
 * A class or test id that names the node a control or an indicator
 * (`declared-kind.ts`) makes it one too: a category tag drawn as plain text
 * has no box or role to show it.
 */
export type AtomicKind = 'control' | 'icon-control' | 'badge' | 'rating';

export function atomicKind(logical: LogicalTree, id: number): AtomicKind | null {
  const facts = nodeFacts(logical, id);
  const { node } = facts;
  if (isInteractive(facts)) {
    if (node.leaf !== 'input' && isIconOnly(logical, id)) return 'icon-control';
    return node.role !== 'link' || hasVisibleBox(node.style) ? 'control' : null;
  }
  const declared = declaredKind(node);
  if (declared === 'control') return isIconOnly(logical, id) ? 'icon-control' : 'control';
  if (declared === 'indicator') return 'badge';
  if (isDrawnControl(facts)) return 'icon-control';
  if (isPointerStart(facts) && hasVisibleBox(node.style) && isIconOnly(logical, id)) return 'icon-control';
  if (isBadge(logical, id, node) || isIndicatorDot(facts)) return 'badge';
  return isRating(logical, id, node) ? 'rating' : null;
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

/** Text in the badge itself or in plain text labels inside it (MUI's `Chip` puts its words in a `span`). */
function isBadge(logical: LogicalTree, id: number, node: NodeRecord): boolean {
  const style = node.style;
  if (!style || style.borderRadius === '0') return false;
  if (!hasVisibleBackground(style) && !hasBorder(style)) return false;
  if (node.rect[3] > BADGE_MAX_HEIGHT_PX) return false;
  let text = node.text.kind === 'none' ? 0 : node.text.len;
  for (const child of logical.childrenOf(id)) {
    if (isGraphic(logical, child)) continue;
    const kid = logical.tree.nodes[child];
    const isLabel = kid?.leaf === 'text' && logical.childrenOf(child).length === 0 && !isPainted(kid.style);
    if (!kid || !isLabel) return false;
    text += kid.text.len;
  }
  return text > 0 && text <= BADGE_MAX_TEXT_LENGTH;
}

function isRating(logical: LogicalTree, id: number, node: NodeRecord): boolean {
  if (node.text.kind !== 'none' && node.text.kind !== 'number') return false;
  const children = logical.childrenOf(id);
  if (children.length < RATING_MIN_ICONS) return false;
  const tags = new Set(children.map((child) => logical.tree.nodes[child]?.tag));
  return tags.size === 1 && children.every((child) => isIcon(logical, child));
}
