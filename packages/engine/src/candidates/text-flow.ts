import type { NodeRecord } from '@component-atlas/schema';
import { LINK_RUN_MIN_LINKS, LINK_SEPARATOR_MAX_LENGTH, PROSE_MIN_TEXT_LENGTH } from '../config';
import { isPainted } from '../normalise/style-facts';
import { sameBox } from '../tree/logical-tree';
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

export const isInlinePhrasing = (node: NodeRecord): boolean =>
  PHRASING_TAGS.has(node.tag) && isInlineLevel(node);

/**
 * Per node, the text on the lines it lays out: its own text and that of the
 * inline phrasing elements inside it, reached through inline ones only. A
 * nested block (a list inside a list item) has lines of its own and is not
 * counted. Children have larger ids than their parent, so one reverse pass
 * sums every node bottom-up.
 */
function lineTextLengths(tree: SnapshotTree): Int32Array {
  const { nodes, children } = tree;
  const lengths = new Int32Array(nodes.length);
  for (let id = nodes.length - 1; id >= 0; id--) {
    let total = nodes[id]?.text.len ?? 0;
    for (const child of children[id] ?? []) {
      const kid = nodes[child];
      if (kid && isInlinePhrasing(kid)) total += lengths[child] ?? 0;
    }
    lengths[id] = total;
  }
  return lengths;
}

/**
 * Line text is read for every node and for each of its children (surrounding
 * text, text blocks, part counting); computing it once per tree keeps that
 * linear in the page, where walking a paragraph again for each of its words
 * was quadratic.
 */
const lineTextCache = new WeakMap<SnapshotTree, Int32Array>();

function lineTextOf(tree: SnapshotTree): Int32Array {
  let lengths = lineTextCache.get(tree);
  if (!lengths) lineTextCache.set(tree, (lengths = lineTextLengths(tree)));
  return lengths;
}

/**
 * Per node, whether words sit directly in it: text on its own lines, or a
 * child with text of its own (a label `span` laid out as a flex item).
 */
function wordHolders(tree: SnapshotTree): Uint8Array {
  const lineText = lineTextOf(tree);
  const holders = new Uint8Array(tree.nodes.length);
  for (const node of tree.nodes) {
    if ((lineText[node.id] ?? 0) > 0) holders[node.id] = 1;
    if (node.parent !== -1 && node.text.kind !== 'none') holders[node.parent] = 1;
  }
  return holders;
}

const wordHolderCache = new WeakMap<SnapshotTree, Uint8Array>();

/** Whether words sit directly in the element (see `wordHolders`); computed once per tree. */
export function holdsWords(tree: SnapshotTree, id: number): boolean {
  let holders = wordHolderCache.get(tree);
  if (!holders) wordHolderCache.set(tree, (holders = wordHolders(tree)));
  return holders[id] === 1;
}

/** Text on the lines this node lays out (its own and its inline phrasing's): 0 for an icon glyph. */
export const lineTextLength = (tree: SnapshotTree, id: number): number => lineTextOf(tree)[id] ?? 0;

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
  const line = lineBlockOf(tree, node);
  if (!line) return 0;
  const lineText = lineTextOf(tree);
  return (lineText[line.block.id] ?? 0) - (line.reachable ? (lineText[id] ?? 0) : 0);
}

/** Per node, the links on the lines it lays out and the text inside them. */
interface LineLinks {
  readonly count: Int32Array;
  readonly text: Int32Array;
}

/**
 * Links reached through inline phrasing only, as line text is
 * (`lineTextLengths`), each counted whole with its line text: a link inside
 * a link is part of the outer one. One reverse pass, children before their
 * parent.
 */
function lineLinksOfTree(tree: SnapshotTree): LineLinks {
  const { nodes, children } = tree;
  const lineText = lineTextOf(tree);
  const count = new Int32Array(nodes.length);
  const text = new Int32Array(nodes.length);
  for (let id = nodes.length - 1; id >= 0; id--) {
    if (nodes[id]?.role === 'link') {
      count[id] = 1;
      text[id] = lineText[id] ?? 0;
      continue;
    }
    for (const child of children[id] ?? []) {
      const kid = nodes[child];
      if (!kid || !isInlinePhrasing(kid)) continue;
      count[id] = (count[id] ?? 0) + (count[child] ?? 0);
      text[id] = (text[id] ?? 0) + (text[child] ?? 0);
    }
  }
  return { count, text };
}

const lineLinksCache = new WeakMap<SnapshotTree, LineLinks>();

/** Computed once per tree, as line text is: every node of a page asks whether it is in a run. */
function lineLinksOf(tree: SnapshotTree): LineLinks {
  let links = lineLinksCache.get(tree);
  if (!links) lineLinksCache.set(tree, (links = lineLinksOfTree(tree)));
  return links;
}

/**
 * The block a phrasing element is laid out inline in (its first ancestor not
 * laid out inline), and whether inline phrasing links the element to it all
 * the way up, so the element's own line text is part of the block's.
 */
function lineBlockOf(tree: SnapshotTree, node: NodeRecord): { block: NodeRecord; reachable: boolean } | null {
  let reachable = true;
  let block = tree.nodes[node.parent];
  while (block && isInlineLevel(block)) {
    reachable &&= isInlinePhrasing(block);
    block = tree.nodes[block.parent];
  }
  return block ? { block, reachable } : null;
}

/**
 * A link in a run of links: a line made of LINK_RUN_MIN_LINKS links or more
 * with nothing between them but separators (`new | past | comments`, a
 * footer's `Guidelines · FAQ · API`), at most LINK_SEPARATOR_MAX_LENGTH
 * characters per gap. Such a line is a navigation set as text, not a
 * sentence: every word in it is a link, so the other links' words are no
 * prose around this one. A word between two links (`Terms and Privacy`) is
 * a sentence. Lengths only, so a scan that redacts text reads it the same.
 */
export function isInLinkRun(tree: SnapshotTree, id: number): boolean {
  const node = tree.nodes[id];
  if (node?.role !== 'link' || !isInlinePhrasing(node)) return false;
  const line = lineBlockOf(tree, node);
  if (!line?.reachable) return false;
  const links = lineLinksOf(tree);
  const count = links.count[line.block.id] ?? 0;
  if (count < LINK_RUN_MIN_LINKS) return false;
  const between = (lineTextOf(tree)[line.block.id] ?? 0) - (links.text[line.block.id] ?? 0);
  return between <= LINK_SEPARATOR_MAX_LENGTH * (count - 1);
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
  return (lineTextOf(tree)[id] ?? 0) >= minLength;
}

/**
 * A block laid out as one line of words: it holds nothing but inline
 * phrasing other than links, and line breaks, with text or only breaks (a
 * blank line). The lines of a code editor (`div.cm-line`) and a `div` of
 * words styled span by span are written this way; their spans are the
 * words' type, not parts. A block with links in it (a page footer of
 * copyright text and links) is a paragraph or a component, not a line of type.
 */
export function isTextLine(tree: SnapshotTree, id: number): boolean {
  const children = tree.children[id] ?? [];
  if (children.length === 0) return false;
  const breaksOnly = children.every((child) => tree.nodes[child]?.tag === 'br');
  if (!breaksOnly && (lineTextOf(tree)[id] ?? 0) === 0) return false;
  return children.every((child) => tree.nodes[child]?.tag === 'br' || isInlineWord(tree, child));
}

/** Inline phrasing that is a word of the line, not a link out of it. */
const isInlineWord = (tree: SnapshotTree, id: number): boolean =>
  isInlinePhrasingNode(tree, id) && tree.nodes[id]?.role !== 'link';

const isInlinePhrasingNode = (tree: SnapshotTree, id: number): boolean => {
  const node = tree.nodes[id];
  return node !== undefined && isInlinePhrasing(node);
};

const HEADING_TAGS: ReadonlySet<string> = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

/**
 * Elements whose job is to hold text, whatever its length: paragraphs,
 * headings, preformatted code, definition terms and captions. The phrasing
 * inside them (a linked headline, the tokens of highlighted code) is their
 * text, not their parts.
 */
const TEXT_HOLDER_TAGS: ReadonlySet<string> = new Set([
  'p',
  'pre',
  'dt',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'figcaption',
]);

export const isTextHolder = (node: NodeRecord): boolean => TEXT_HOLDER_TAGS.has(node.tag);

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
    if (!sameBox(at, node, tolerancePx)) return false;
    if (TEXT_TAGS.has(at.tag)) return true;
  }
  return false;
}

/** What typeset text is made of: text elements, phrasing and line breaks. */
const TYPESET_TAGS: ReadonlySet<string> = new Set([
  ...TEXT_HOLDER_TAGS,
  ...TEXT_TAGS,
  ...PHRASING_TAGS,
  'br',
]);

/** Roles that keep a text element text: a heading or paragraph is still words. Any other role makes it a unit. */
const TEXT_ROLES: ReadonlySet<string | null> = new Set([null, 'heading', 'paragraph']);

/**
 * Per node, whether it is typeset text: a text element or phrasing,
 * unpainted, with no role but a heading's or paragraph's, holding words or nothing but
 * typeset text. One reverse pass, children before their parent.
 */
function typesetNodes(tree: SnapshotTree): Uint8Array {
  const { nodes, children } = tree;
  const typeset = new Uint8Array(nodes.length);
  for (let id = nodes.length - 1; id >= 0; id--) {
    const node = nodes[id];
    if (!node || !(isTypesetElement(node) || isHeadingPermalink(tree, node))) continue;
    if ((children[id] ?? []).every((child) => typeset[child] === 1)) typeset[id] = 1;
  }
  return typeset;
}

/**
 * A heading's link to itself (`<h2><a href="#usage">Usage</a></h2>`): the
 * anchor docs pages put on each section title so it can be shared, around
 * the title's words or as a glyph beside them. It leads to the heading, so
 * it is the heading's type, not a link out of it. Only an unpainted link
 * with a fragment, directly in a heading, qualifies; the href is not
 * resolved against the page's URL, so a heading linking to another page's
 * section counts too, a rare case.
 */
function isHeadingPermalink(tree: SnapshotTree, node: NodeRecord): boolean {
  const parent = tree.nodes[node.parent];
  return (
    node.role === 'link' &&
    (node.attrs.href?.includes('#') ?? false) &&
    parent !== undefined &&
    HEADING_TAGS.has(parent.tag) &&
    TYPESET_TAGS.has(node.tag) &&
    (node.leaf === null || node.leaf === 'text') &&
    !isPainted(node.style)
  );
}

const isTypesetElement = (node: NodeRecord): boolean =>
  TYPESET_TAGS.has(node.tag) &&
  (node.leaf === null || node.leaf === 'text') &&
  TEXT_ROLES.has(node.role) &&
  !isPainted(node.style);

const typesetCache = new WeakMap<SnapshotTree, Uint8Array>();

/**
 * A block of type: an unpainted box holding a heading or paragraph and
 * otherwise only typeset text, nothing painted, to click or to show (a
 * card's title row, a section's heading and lede). Its look is the type's;
 * a component draws a box, shows media, or does something. Padding is
 * spacing, not a box. A heading counts by its words even when they sit in
 * its permalink, laid out as a block (`isHeadingPermalink`). A row of spans
 * (a meta line) holds no heading or paragraph and is left to the line rules
 * (`isTextLine`).
 */
export function isTypesetBlock(tree: SnapshotTree, id: number): boolean {
  const node = tree.nodes[id];
  const children = tree.children[id] ?? [];
  if (!node || isPainted(node.style)) return false;
  let typeset = typesetCache.get(tree);
  if (!typeset) typesetCache.set(tree, (typeset = typesetNodes(tree)));
  const isTextHolderChild = (child: number): boolean => {
    const kid = tree.nodes[child];
    return kid !== undefined && isTextHolder(kid) && (lineTextOf(tree)[child] ?? 0) > 0;
  };
  // A heading's words may all sit in its permalink, laid out as a block: it holds them all the same.
  const isHeadingChild = (child: number): boolean =>
    HEADING_TAGS.has(tree.nodes[child]?.tag ?? '') && holdsWords(tree, child);
  const isTypesetChild = (child: number): boolean => typeset[child] === 1;
  return (
    children.every(isTypesetChild) &&
    children.some((child) => isTextHolderChild(child) || isHeadingChild(child))
  );
}

/**
 * Where text is typed: an editable text box (`role="textbox"`, which code
 * editors such as CodeMirror and Monaco set on their editable surface) or a
 * `textarea`. What sits inside one is the text being edited, line by line,
 * not a component of the page.
 */
const isTextEntry = (node: NodeRecord): boolean => node.role === 'textbox' || node.tag === 'textarea';

/** Per node, whether an ancestor is a text entry. One forward pass: a parent's id is below its children's. */
function textEntryContents(tree: SnapshotTree): Uint8Array {
  const inside = new Uint8Array(tree.nodes.length);
  for (const node of tree.nodes) {
    const parent = tree.nodes[node.parent];
    if (parent && (inside[parent.id] === 1 || isTextEntry(parent))) inside[node.id] = 1;
  }
  return inside;
}

const textEntryCache = new WeakMap<SnapshotTree, Uint8Array>();

/** Whether the element is inside a text entry (see `isTextEntry`): the lines of a code editor, say. */
export function isInsideTextEntry(tree: SnapshotTree, id: number): boolean {
  let inside = textEntryCache.get(tree);
  if (!inside) textEntryCache.set(tree, (inside = textEntryContents(tree)));
  return inside[id] === 1;
}
