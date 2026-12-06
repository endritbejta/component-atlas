import {
  INTERACTIVE_ROLES,
  LANDMARK_ROLES,
  type NodeRecord,
  type RejectionReason,
} from '@component-atlas/schema';
import type { EngineSettings } from '../config';
import { declaredKind } from '../fingerprint/declared-kind';
import { hasBoxStyle, isPainted } from '../normalise/style-facts';
import { isProse } from './text-flow';

/** A logical node as the meaningfulness test sees it. */
export interface BoxFacts {
  /** The innermost node of the wrapper chain: its tag, role, style and text. */
  readonly node: NodeRecord;
  /** Children after wrapper collapsing. */
  readonly childCount: number;
}

/** What the candidate rules see of a logical node. */
export interface NodeFacts extends BoxFacts {
  /** Children that are parts rather than words of its text (`text-content.ts`). */
  readonly partCount: number;
  /** Elements in the subtree of the chain's outermost node, the chain included. */
  readonly subtreeSize: number;
  /** The logical parent, or null for the root. */
  readonly parent: BoxFacts | null;
  /**
   * Own text of the block this phrasing element is laid out inline in, or 0
   * when it is not a word of any (see `text-flow.ts`).
   */
  readonly surroundingText: number;
  /** A paragraph or term holding a sentence of phrasing only (see `text-flow.ts`). */
  readonly textBlock: boolean;
  /** The whole content of a heading, paragraph or text span (see `text-flow.ts`). */
  readonly fillsTextElement: boolean;
  /** The rect tolerance wrapper collapsing used: two rects this close are one box. */
  readonly rectTolerancePx: number;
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
 * out as a box or wrap other elements ("styled link", plan §6.4), so that
 * inline links in running text do not become components.
 */
export function isInteractive({ node, childCount }: BoxFacts): boolean {
  if (node.leaf === 'input') return true;
  if (node.role === null || !INTERACTIVE_ROLES.has(node.role)) return false;
  if (node.role !== 'link') return true;
  return (
    childCount > 0 || hasBoxStyle(node.style) || (node.style !== undefined && node.style.display !== 'inline')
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

const TABLE_CELL_TAGS: ReadonlySet<string> = new Set(['td', 'th']);
const TABLE_CELL_ROLES: ReadonlySet<string> = new Set(['cell', 'gridcell', 'columnheader', 'rowheader']);

/**
 * A data cell is a slot of its row: what it is comes from its column, and
 * no design system reuses "a cell" apart from the table that lays it out.
 * The row is the component. A cell the user acts on (a calendar day, a
 * selectable grid cell) shows it with a pointer and stays a candidate.
 */
const isTableSlot = (node: NodeRecord): boolean =>
  (TABLE_CELL_TAGS.has(node.tag) || (node.role !== null && TABLE_CELL_ROLES.has(node.role))) &&
  node.style?.cursor !== 'pointer';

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
  return node.rect.every((value, i) => Math.abs(value - (parent.node.rect[i] ?? value)) <= rectTolerancePx);
}

/**
 * Shows nothing but paint: no children, no text, no image or input, and
 * nothing to click. A divider line, a chart bar, a gridline, a CSS-drawn
 * icon or dot. It decorates the component around it and is never one on its
 * own, however often it repeats.
 */
const isDecoration = (facts: BoxFacts): boolean =>
  facts.childCount === 0 &&
  facts.node.leaf === null &&
  facts.node.text.kind === 'none' &&
  !isInteractive(facts);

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

const MEDIA_LEAVES: ReadonlySet<string> = new Set(['img', 'svg', 'video', 'canvas']);

/**
 * An image, graphic or chart on its own, with nothing to click: content of
 * the card, article or hero around it, not a component (a product photo, an
 * illustration, an icon beside a heading). A round image is an avatar,
 * which designers do name and reuse, and stays.
 */
const isLoneMedia = (facts: BoxFacts): boolean => {
  const { node } = facts;
  const media = (node.leaf !== null && MEDIA_LEAVES.has(node.leaf)) || node.tag === 'picture';
  return media && node.style?.borderRadius !== 'pill' && !isInteractive(facts);
};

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
      isProse(facts.surroundingText, isPainted(facts.node.style)) ||
      (facts.textBlock && !isPainted(facts.node.style)) ||
      isTextLink(facts),
  },
  {
    reason: 'not_meaningful',
    rejects: (facts) =>
      !isMeaningful(facts) ||
      isDecoration(facts) ||
      isLoneMedia(facts) ||
      isTableSlot(facts.node) ||
      isControlFace(facts),
  },
];

/** The reason a node is not a candidate, or null when it is one. */
export function rejectionReason(facts: NodeFacts, settings: EngineSettings): RejectionReason | null {
  return REJECTION_RULES.find((rule) => rule.rejects(facts, settings))?.reason ?? null;
}
