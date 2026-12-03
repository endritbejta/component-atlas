import type { NodeRecord } from '@component-atlas/schema';
import { PROSE_MIN_TEXT_LENGTH } from '../config';
import type { SnapshotTree } from '../tree/snapshot-tree';

/**
 * Text-level (phrasing) elements: the ones a sentence is made of. Other
 * inline elements (an inline `form`, an `img`, a `button`) are not words,
 * whatever their layout.
 */
const PHRASING_TAGS: ReadonlySet<string> = new Set(
  (
    'a abbr b bdi bdo cite code data del dfn em i ins kbd mark q s samp small span strong sub sup ' +
    'time u var'
  ).split(' '),
);

/**
 * Blocks whose job is to hold text, with the text that makes them so: a
 * paragraph once it holds a sentence (a `p` of rating stars holds none), a
 * definition term (the heading of its `dd`, an API signature) whatever its
 * length.
 */
const TEXT_BLOCK_MIN_LENGTH: ReadonlyMap<string, number> = new Map([
  ['p', PROSE_MIN_TEXT_LENGTH],
  ['dt', 1],
]);

/** Laid out inline. Without a style vector (pass 2 skipped it), the tag's default decides. */
const isInlineLevel = (node: NodeRecord): boolean =>
  node.style ? node.style.display === 'inline' : PHRASING_TAGS.has(node.tag);

const isInlinePhrasing = (node: NodeRecord): boolean => PHRASING_TAGS.has(node.tag) && isInlineLevel(node);

/**
 * Text on the lines `block` lays out: its own text and that of the inline
 * phrasing elements inside it, reached through inline ones only, leaving out
 * the subtree of `skip`. A nested block (a list inside a list item) has
 * lines of its own and is not counted.
 */
function lineText(tree: SnapshotTree, block: number, skip: number): number {
  let total = 0;
  const stack = [block];
  while (stack.length > 0) {
    const id = stack.pop() ?? block;
    const node = tree.nodes[id];
    if (!node) continue;
    total += node.text.len;
    for (const child of tree.children[id] ?? []) {
      const kid = tree.nodes[child];
      if (child !== skip && kid && isInlinePhrasing(kid)) stack.push(child);
    }
  }
  return total;
}

/**
 * How much text shares the lines of a phrasing element laid out inline:
 * the rest of the paragraph, list item or label it is a word of. The block
 * is its first ancestor not laid out inline. 0 when the element is not
 * inline phrasing, or its lines hold nothing else (a link alone in a nav
 * item).
 */
export function surroundingTextLength(tree: SnapshotTree, id: number): number {
  const node = tree.nodes[id];
  if (!node || !isInlinePhrasing(node)) return 0;
  let block = tree.nodes[node.parent];
  while (block && isInlineLevel(block)) block = tree.nodes[block.parent];
  return block ? lineText(tree, block.id, id) : 0;
}

/**
 * Typography (docs/labelling.md): inline code, a cross-reference link or an
 * emphasised parameter name in running text, however often it repeats. An
 * unpainted element is a word wherever other text shares its lines. A
 * painted one (a background, a border) is inline code only inside a
 * sentence; beside a short label it is a badge, a component.
 */
export const isProse = (surroundingText: number, painted: boolean): boolean =>
  surroundingText >= (painted ? PROSE_MIN_TEXT_LENGTH : 1);

/**
 * A paragraph or definition term holding text and nothing but phrasing:
 * typography, like the words in it, whatever links or code it contains.
 */
export function isTextBlock(tree: SnapshotTree, id: number): boolean {
  const node = tree.nodes[id];
  const minLength = node ? TEXT_BLOCK_MIN_LENGTH.get(node.tag) : undefined;
  if (minLength === undefined) return false;
  const children = tree.children[id] ?? [];
  if (!children.every((child) => isInlinePhrasingNode(tree, child))) return false;
  return lineText(tree, id, -1) >= minLength;
}

const isInlinePhrasingNode = (tree: SnapshotTree, id: number): boolean => {
  const node = tree.nodes[id];
  return node !== undefined && isInlinePhrasing(node);
};

/** Elements that hold a run of text: headings, paragraphs and text spans. */
const TEXT_TAGS: ReadonlySet<string> = new Set([
  'p',
  'span',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'em',
  'strong',
  'small',
]);

/**
 * Whether the element is the whole content of a text element: up its chain of
 * only-child ancestors with the same box, one is a heading, paragraph or text
 * span. Wrapper collapsing may already have folded a bare `span` into it, so
 * the raw tree is walked, not the logical one.
 */
export function fillsTextElement(tree: SnapshotTree, id: number, tolerancePx: number): boolean {
  const node = tree.nodes[id];
  if (!node) return false;
  for (let at = tree.nodes[node.parent]; at; at = tree.nodes[at.parent]) {
    if ((tree.children[at.id]?.length ?? 0) !== 1) return false;
    if (!at.rect.every((value, i) => Math.abs(value - (node.rect[i] ?? value)) <= tolerancePx)) return false;
    if (TEXT_TAGS.has(at.tag)) return true;
  }
  return false;
}
