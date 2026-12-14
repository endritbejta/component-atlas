import {
  INTERACTIVE_ROLES,
  LANDMARK_ROLES,
  type NodeRecord,
  type RejectionReason,
} from '@component-atlas/schema';
import { DOT_MAX_PX, DRAWN_CONTROL_MIN_PX, ICON_MAX_PX, type EngineSettings } from '../config';
import { declaredKind } from '../fingerprint/declared-kind';
import {
  hasBoxStyle,
  hasPaint,
  hasVisibleBackground,
  hasVisibleBox,
  isPainted,
} from '../normalise/style-facts';
import { sameBox } from '../tree/logical-tree';
import { isProse } from './text-flow';

/** A logical node as the meaningfulness test sees it. */
export interface BoxFacts {
  /** The innermost node of the wrapper chain: its tag, role, style and text. */
  readonly node: NodeRecord;
  /** Children after wrapper collapsing. */
  readonly childCount: number;
  /** A link in a line of links and separators only (see `text-flow.ts`, `isInLinkRun`). */
  readonly inLinkRun: boolean;
}

/** What the candidate rules see of a node's logical parent. */
export interface ParentFacts extends BoxFacts {
  /** Words sit directly in it: its own line text, or a child with text (`text-flow.ts`). */
  readonly holdsWords: boolean;
}

/** What the candidate rules see of a logical node. */
export interface NodeFacts extends BoxFacts {
  /** Children that are parts rather than words of its text (`text-content.ts`). */
  readonly partCount: number;
  /** Elements in the subtree of the chain's outermost node, the chain included. */
  readonly subtreeSize: number;
  /** The logical parent, or null for the root. */
  readonly parent: ParentFacts | null;
  /**
   * Own text of the block this phrasing element is laid out inline in, or 0
   * when it is not a word of any (see `text-flow.ts`).
   */
  readonly surroundingText: number;
  /** A paragraph or term holding a sentence of phrasing only (see `text-flow.ts`). */
  readonly textBlock: boolean;
  /** A block holding only inline phrasing and line breaks: one line of text (see `text-flow.ts`). */
  readonly textLine: boolean;
  /** An unpainted box holding only headings, paragraphs and phrasing (see `text-flow.ts`). */
  readonly typesetBlock: boolean;
  /** Inside an editable text box or a `textarea`: text being edited (see `text-flow.ts`). */
  readonly enteredText: boolean;
  /** The whole content of a heading, paragraph or text span (see `text-flow.ts`). */
  readonly fillsTextElement: boolean;
  /** No text, and one child that is an icon (`graphics.ts`). */
  readonly framesIcon: boolean;
  /** The rect tolerance wrapper collapsing used: two rects this close are one box. */
  readonly rectTolerancePx: number;
  /** The chain's outermost node is laid out in a line of text (`display: inline…`), not as a block. */
  readonly setInLine: boolean;
}

/**
 * ARIA makes `form` and `region` landmarks only when they have an accessible
 * name; otherwise every `<form>` around one button and every `<section>`
 * would be a page region. Only `aria-label` is in the snapshot, so a form
 * named by `aria-labelledby` alone is missed: the cost is a landmark read as
 * an ordinary candidate, not a false region.
 */
const NAMED_LANDMARK_ROLES: ReadonlySet<string> = new Set(['form', 'region']);

export const isLandmark = (node: NodeRecord): boolean =>
  node.role !== null &&
  LANDMARK_ROLES.has(node.role) &&
  (!NAMED_LANDMARK_ROLES.has(node.role) || (node.attrs['aria-label'] ?? '').trim() !== '');

/**
 * The page's main content area. ARIA makes it a landmark, but it is not a
 * region a site reuses: there is one per page and it holds the components
 * rather than being one (plan §6.4 lists header, footer, nav, aside, form
 * and dialog). Naming still reads it as the context around its contents.
 */
const CONTENT_AREA_ROLES: ReadonlySet<string> = new Set(['main']);

/** A landmark the inventory lists as a component even when it occurs once: every landmark but the content area. */
export const isRegionLandmark = (node: NodeRecord): boolean =>
  isLandmark(node) && !CONTENT_AREA_ROLES.has(node.role ?? '');

/**
 * Buttons, inputs, tabs, menu items and so on; links only when they are laid
 * out as a box, wrap other elements ("styled link", plan §6.4) or stand in a
 * run of links (a navigation set as text), so that inline links in running
 * text do not become components.
 */
export function isInteractive({ node, childCount, inLinkRun }: BoxFacts): boolean {
  if (node.leaf === 'input') return true;
  if (node.role === null || !INTERACTIVE_ROLES.has(node.role)) return false;
  if (node.role !== 'link') return true;
  return (
    childCount > 0 ||
    inLinkRun ||
    hasBoxStyle(node.style) ||
    (node.style !== undefined && node.style.display !== 'inline')
  );
}

/** Tags whose meaning makes them a unit, whatever they look like. Text-only ones are caught as plain text first. */
const SEMANTIC_TAGS: ReadonlySet<string> = new Set([
  'article',
  'figure',
  'table',
  'li',
  'fieldset',
  'details',
  'dialog',
]);

const isSemantic = (node: NodeRecord): boolean => SEMANTIC_TAGS.has(node.tag) || isRegionLandmark(node);

const isCustomElement = (node: NodeRecord): boolean => node.tag.includes('-');

/**
 * Plan §6.4's "meaningful": a box, a control, a semantic unit, a group of
 * parts (two words of a sentence are not a group), a custom element, or a
 * unit its author names as a control or an indicator.
 */
const isMeaningful = (facts: NodeFacts): boolean =>
  hasBoxStyle(facts.node.style) ||
  isInteractive(facts) ||
  isSemantic(facts.node) ||
  facts.partCount >= 2 ||
  isCustomElement(facts.node) ||
  declaredKind(facts.node) !== null;

const DATA_CELL_TAGS: ReadonlySet<string> = new Set(['td']);
const DATA_CELL_ROLES: ReadonlySet<string> = new Set(['cell', 'gridcell']);
const HEADER_CELL_TAGS: ReadonlySet<string> = new Set(['th']);
const HEADER_CELL_ROLES: ReadonlySet<string> = new Set(['columnheader', 'rowheader']);

const isCellOf = (node: NodeRecord, tags: ReadonlySet<string>, roles: ReadonlySet<string>): boolean =>
  tags.has(node.tag) || (node.role !== null && roles.has(node.role));

/**
 * A cell is a slot of its row: what it is comes from its column, and no
 * design system reuses "a cell" apart from the table that lays it out. The
 * row is the component. A data cell the user acts on (a calendar day, a
 * selectable grid cell) shows it with a pointer and stays a candidate. A
 * header cell stays a slot even then: clicking it sorts or resizes its
 * column, which is the table's behaviour, and it is drawn as a piece of the
 * header row it labels.
 */
const isTableSlot = (node: NodeRecord): boolean =>
  isCellOf(node, HEADER_CELL_TAGS, HEADER_CELL_ROLES) ||
  (isCellOf(node, DATA_CELL_TAGS, DATA_CELL_ROLES) && node.style?.cursor !== 'pointer');

/**
 * The face of a control: the only child of a button or styled link, filling
 * its box, and not a control itself (the colour painted inside a swatch
 * button). On screen it is the control, which is already a candidate;
 * listing both would report every instance twice (docs/labelling.md: "a
 * wrapper and its only child of the same size are one box"). Wrapper
 * collapsing cannot merge them because the control has a role. Around a
 * non-control parent (a grid `li`, an unstyled group) the child is the unit
 * and the parent the slot, so the child stays.
 */
function isControlFace(facts: NodeFacts): boolean {
  const { node, parent, rectTolerancePx } = facts;
  if (parent?.childCount !== 1 || !isInteractive(parent) || isInteractive(facts)) return false;
  return sameBox(node, parent.node, rectTolerancePx);
}

/**
 * Shows nothing but paint: no children, no text, no image or input, and
 * nothing to click. A divider line, a chart bar, a gridline, a CSS-drawn
 * icon or dot. It decorates the component around it and is never one on its
 * own, however often it repeats. Some empty boxes are not paint: one whose
 * background is an image shows a picture (an avatar or a flag drawn as a
 * `span`); one its author names an indicator (a `badge` status dot), or a
 * dot beside words (`isIndicatorDot`), is read by its colour; and one where
 * the pointer starts is a control drawn in CSS (`isDrawnControl`).
 */
const isDecoration = (facts: NodeFacts): boolean =>
  isEmptyBox(facts) &&
  !isBackgroundPicture(facts) &&
  declaredKind(facts.node) === null &&
  !isInteractive(facts) &&
  !isDrawnControl(facts) &&
  !isIndicatorDot(facts);

const isEmptyBox = ({ node, childCount }: BoxFacts): boolean =>
  childCount === 0 && node.leaf === null && node.text.kind === 'none';

/**
 * A control drawn in CSS: an empty box, control-sized, where the pointer
 * starts. With nothing of its own to show, what the user sees and clicks
 * is drawn by its paint or its pseudo-elements (a custom checkbox's
 * `label::before`, a toggle's knob), and the native input it drives is
 * hidden; the snapshot keeps neither. A `label` needs no paint of its own
 * to count: an empty label exists only to draw and drive its control.
 */
export const isDrawnControl = (facts: NodeFacts): boolean => {
  const { node } = facts;
  const [, , width, height] = node.rect;
  return (
    isEmptyBox(facts) &&
    isPointerStart(facts) &&
    Math.min(width, height) >= DRAWN_CONTROL_MIN_PX &&
    Math.max(width, height) <= ICON_MAX_PX &&
    (node.tag === 'label' || hasVisibleBox(node.style))
  );
};

/**
 * An indicator dot: a small round painted box with nothing in it, beside
 * words (the dot before a status, an unread marker by a name). Its colour
 * is the message, as a badge's word is. A dot on a painted chip or button
 * is that unit's face, and a run of dots with no words (a carousel pager)
 * is one indicator drawn dot by dot: both stay decoration.
 */
export const isIndicatorDot = (facts: NodeFacts): boolean => {
  const { node, parent } = facts;
  const { style } = node;
  const [, , width, height] = node.rect;
  return (
    isEmptyBox(facts) &&
    style?.borderRadius === 'pill' &&
    hasVisibleBackground(style) &&
    width <= DOT_MAX_PX &&
    height <= DOT_MAX_PX &&
    parent?.holdsWords === true &&
    !hasPaint(parent.node.style)
  );
};

/** An empty box whose background is an image: a picture drawn in CSS, as `img` would draw it. */
const isBackgroundPicture = (facts: BoxFacts): boolean =>
  isEmptyBox(facts) && facts.node.style?.backgroundImage === 'url';

/**
 * A link that is all of a heading's, paragraph's or text span's content:
 * that text made clickable (a card's headline, its teaser, its eyebrow),
 * typography like the text itself. A link that is a list's whole item (a
 * footer link in its `li`) is not inside a text element and stays.
 */
const isTextLink = ({ node, childCount, fillsTextElement }: NodeFacts): boolean =>
  node.role === 'link' &&
  childCount === 0 &&
  node.text.kind !== 'none' &&
  !hasBoxStyle(node.style) &&
  fillsTextElement;

/**
 * One line of text in a generic block (`isTextLine`), unpainted: the lines
 * of a code editor, a `div` of words styled span by span. Padding before a
 * code line is its indent, not a box. A list item or other semantic unit
 * keeps its meaning, and a declared control or indicator, or anything to
 * click, is never typography.
 */
const isPlainLine = (facts: NodeFacts): boolean =>
  facts.textLine &&
  !isPainted(facts.node.style) &&
  !isSemantic(facts.node) &&
  !isInteractive(facts) &&
  declaredKind(facts.node) === null;

/** HTML's text-level semantics for computer text: code, a key to press, program output, a variable. */
const COMPUTER_TEXT_TAGS: ReadonlySet<string> = new Set(['code', 'kbd', 'samp', 'var']);

/**
 * Computer text set in a line: a code literal in an admonition, the ⌘ K
 * hint in a search button. It marks up words, as `em` does, and is
 * typography wherever it sits and however it is painted (docs/labelling.md),
 * not only inside a sentence (`isProse`). A code block is a `pre` laid out
 * as a block and stays a candidate; a declared or clickable unit is never
 * typography.
 */
const isComputerText = (facts: NodeFacts): boolean =>
  COMPUTER_TEXT_TAGS.has(facts.node.tag) &&
  facts.setInLine &&
  !isInteractive(facts) &&
  declaredKind(facts.node) === null;

/**
 * A heading block or a title and its lede, unpainted (`isTypesetBlock`): a
 * card's title row, a section's intro. Typography, like the text elements
 * it holds (docs/labelling.md); a semantic unit, a custom element, a
 * declared unit, or one to click is never typography.
 */
const isTypeset = (facts: NodeFacts): boolean =>
  facts.typesetBlock &&
  !isSemantic(facts.node) &&
  !isCustomElement(facts.node) &&
  !isInteractive(facts) &&
  declaredKind(facts.node) === null;

const MEDIA_LEAVES: ReadonlySet<string> = new Set(['img', 'svg', 'video', 'canvas']);

/**
 * An image, graphic or chart on its own, with nothing to click: content of
 * the card, article or hero around it, not a component (a product photo, an
 * illustration, an icon beside a heading), whether an element or a CSS
 * background draws it. A round image is an avatar, which designers do name
 * and reuse, and stays.
 */
const isLoneMedia = (facts: BoxFacts): boolean => {
  const { node } = facts;
  const media =
    (node.leaf !== null && MEDIA_LEAVES.has(node.leaf)) ||
    node.tag === 'picture' ||
    isBackgroundPicture(facts);
  return media && node.style?.borderRadius !== 'pill' && !isInteractive(facts);
};

/**
 * The pointer cursor starts here: the page made this box the thing to click,
 * as `role` would. An inherited pointer (an icon inside a card link) says
 * nothing about the icon.
 */
export const isPointerStart = ({ node, parent }: Pick<NodeFacts, 'node' | 'parent'>): boolean =>
  node.style?.cursor === 'pointer' && parent?.node.style?.cursor !== 'pointer';

/**
 * A tile or circle an icon is set in, with nothing to click (docs/labelling.md:
 * an icon tile belongs to its parent). Feature lists, stat cards and file
 * pickers frame their icons this way; the frame is how the icon is drawn.
 * Where the pointer starts it is a control (a custom checkbox), and a box
 * its author names a control or indicator stays one.
 */
const isIconTile = (facts: NodeFacts): boolean =>
  facts.framesIcon &&
  hasVisibleBox(facts.node.style) &&
  !isInteractive(facts) &&
  !isPointerStart(facts) &&
  declaredKind(facts.node) === null;

const area = ({ rect }: NodeRecord): number => rect[2] * rect[3];

interface RejectionRule {
  readonly reason: RejectionReason;
  readonly rejects: (facts: NodeFacts, settings: EngineSettings) => boolean;
}

/** Plan §6.4, in order; the first rule that rejects a node names the reason. */
export const REJECTION_RULES: readonly RejectionRule[] = [
  { reason: 'hidden', rejects: ({ node }) => node.hidden !== undefined },
  { reason: 'too_small', rejects: ({ node }, settings) => area(node) < settings.minCandidateArea },
  {
    reason: 'too_large',
    rejects: ({ node, subtreeSize }, settings) =>
      subtreeSize > settings.maxCandidateSubtreeSize && !isRegionLandmark(node),
  },
  {
    reason: 'plain_text',
    rejects: (facts) =>
      (facts.node.leaf === 'text' &&
        !hasBoxStyle(facts.node.style) &&
        !isInteractive(facts) &&
        declaredKind(facts.node) === null) ||
      // The other links of a run are its neighbours, not a sentence around it.
      (!facts.inLinkRun && isProse(facts.surroundingText, isPainted(facts.node.style))) ||
      (facts.textBlock && !isPainted(facts.node.style)) ||
      isTextLink(facts) ||
      isPlainLine(facts) ||
      isComputerText(facts) ||
      isTypeset(facts) ||
      facts.enteredText,
  },
  {
    reason: 'not_meaningful',
    rejects: (facts) =>
      !isMeaningful(facts) ||
      isDecoration(facts) ||
      isLoneMedia(facts) ||
      isIconTile(facts) ||
      isTableSlot(facts.node) ||
      isControlFace(facts),
  },
];

/** The reason a node is not a candidate, or null when it is one. */
export function rejectionReason(facts: NodeFacts, settings: EngineSettings): RejectionReason | null {
  return REJECTION_RULES.find((rule) => rule.rejects(facts, settings))?.reason ?? null;
}
