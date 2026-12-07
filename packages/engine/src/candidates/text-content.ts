import { isPainted } from '../normalise/style-facts';
import type { LogicalTree } from '../tree/logical-tree';
import { isInlinePhrasing, isProse, isTextHolder, lineTextLength, surroundingTextLength } from './text-flow';

/**
 * Whether a logical child is a word of its parent's text rather than a part
 * of it (plan §6.3: "text never enters structure"): inline phrasing that
 * carries text, inside an element whose job is to hold text (a paragraph, a
 * heading, a `pre`), or anywhere candidate selection reads it as typography
 * because other text shares its lines. A phrasing element without text (an
 * `<i>` icon glyph, a star of a rating) is a part.
 *
 * Candidate selection counts a node's parts with it: a span of three
 * emphasised words is a run of text, not a group of three things.
 */
export function isTextContent(logical: LogicalTree, parent: number, child: number): boolean {
  const { nodes } = logical.tree;
  const node = nodes[child];
  const holder = nodes[parent];
  if (!node || !holder || !isInlinePhrasing(node) || lineTextLength(logical.tree, child) === 0) return false;
  if (isTextHolder(holder)) return true;
  const outer = logical.outerOf[child] ?? child;
  return isProse(surroundingTextLength(logical.tree, outer), isPainted(node.style));
}
