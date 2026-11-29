import {
  INTERACTIVE_ROLES,
  LANDMARK_ROLES,
  type NodeRecord,
  type RejectionReason,
} from '@component-atlas/schema';
import type { EngineSettings } from '../config';
import { hasBoxStyle } from '../normalise/style-facts';

/** What the candidate rules see of a logical node. */
export interface NodeFacts {
  /** The innermost node of the wrapper chain: its tag, role, style and text. */
  readonly node: NodeRecord;
  /** Children after wrapper collapsing. */
  readonly childCount: number;
  /** Elements in the subtree of the chain's outermost node, the chain included. */
  readonly subtreeSize: number;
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
 * Buttons, inputs, tabs, menu items and so on; links only when they are laid
 * out as a box or wrap other elements ("styled link", plan §6.4), so that
 * inline links in running text do not become components.
 */
export function isInteractive({ node, childCount }: NodeFacts): boolean {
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

const isSemantic = (node: NodeRecord): boolean => SEMANTIC_TAGS.has(node.tag) || isLandmark(node);

const isCustomElement = (node: NodeRecord): boolean => node.tag.includes('-');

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
      subtreeSize > settings.maxCandidateSubtreeSize && !isLandmark(node),
  },
  {
    reason: 'plain_text',
    rejects: (facts) => facts.node.leaf === 'text' && !hasBoxStyle(facts.node.style) && !isInteractive(facts),
  },
  {
    reason: 'not_meaningful',
    rejects: (facts) =>
      !(
        hasBoxStyle(facts.node.style) ||
        isInteractive(facts) ||
        isSemantic(facts.node) ||
        facts.childCount >= 2 ||
        isCustomElement(facts.node)
      ),
  },
];

/** The reason a node is not a candidate, or null when it is one. */
export function rejectionReason(facts: NodeFacts, settings: EngineSettings): RejectionReason | null {
  return REJECTION_RULES.find((rule) => rule.rejects(facts, settings))?.reason ?? null;
}
