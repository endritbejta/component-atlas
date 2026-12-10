import { ICON_MAX_PX } from '../config';
import type { LogicalTree } from '../tree/logical-tree';

/**
 * Graphics as both candidate selection and atomic kinds read them: what
 * counts as a picture, and when a picture is only an icon.
 */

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

/** No text of its own and exactly one child, an icon: the tile or circle an icon is set in. */
export function framesIcon(logical: LogicalTree, id: number): boolean {
  const node = logical.tree.nodes[id];
  const children = logical.childrenOf(id);
  const [only] = children;
  return node?.text.kind === 'none' && children.length === 1 && only !== undefined && isIcon(logical, only);
}
