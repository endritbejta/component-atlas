import { INTERACTIVE_ROLES, type NodeRecord } from '@component-atlas/schema';
import type { EngineSettings } from '../config';
import { isUnitTag } from '../components/nesting';
import { declaredKind } from '../fingerprint/declared-kind';
import { hasPaint } from '../normalise/style-facts';
import { sameBox, type LogicalTree } from '../tree/logical-tree';
import { isRegionLandmark } from './rules';

/**
 * A component sits on the tightest box that holds all of it (docs/labelling.md,
 * "Which node to label"; the user's decision in task 21). An unpainted
 * wrapper around one link, button or painted box adds spacing and nothing
 * else a user sees: the footer `li` stretched to its column around a short
 * link, the nav `li` padded around its link, the bare grid `div` around a
 * button. The child is the component, so a candidate that is such a frame is
 * reported as its child. Grouping, naming, confidence and the instance's box
 * then all come from the child, because the child is what the rest of the
 * pipeline sees.
 *
 * Only a frame bigger than its child yields. Around a child of its own size
 * the two are one box, and the labels may sit on either ("a wrapper and its
 * only child of the same size are one box"); on the tuning pages they sit on
 * the list item 85 times in 93 where the link inside paints the box (a
 * sidebar row, an audio tool, a page number), so the frame, the candidate
 * the earlier rules chose, stays. Wrapper collapsing (`logical-tree.ts`)
 * already merges a same-size frame with no role.
 */
export interface TightBox {
  /** The logical node that is the component's box. */
  readonly node: number;
  /** Logical nodes strictly between the candidate and that box: frames too, never candidates. */
  readonly between: readonly number[];
}

/**
 * The box candidate `id` tightens to, or null when it is its own tightest
 * box. Walks down a chain of single-child frames (`li > span > a`) until it
 * reaches a node that carries the item.
 */
export function tightestBox(logical: LogicalTree, id: number, settings: EngineSettings): TightBox | null {
  const { nodes } = logical.tree;
  const candidate = nodes[id];
  if (!candidate) return null;
  const between: number[] = [];
  // Ids grow down the tree, so the walk ends.
  for (let at = id; ;) {
    const node = nodes[at];
    const children = logical.childrenOf(at);
    const [only] = children;
    const child = only === undefined ? undefined : nodes[only];
    if (!node || children.length !== 1 || !child || !isFrame(node)) return null;
    if (carriesItem(logical, child, settings)) {
      return sameBox(candidate, child, logical.rectTolerancePx) ? null : { node: child.id, between };
    }
    between.push(child.id);
    at = child.id;
  }
}

/**
 * Adds nothing a user sees around its content: no paint (padding is
 * spacing, and rounded corners alone draw nothing), no text or graphic of
 * its own, nothing to click, and not a unit its author declares (a
 * landmark, an `article`, a custom element, a class that names a control or
 * indicator). A wrapper that paints the row is the component's box
 * (docs/labelling.md), so it is never a frame.
 */
const isFrame = (node: NodeRecord): boolean =>
  node.leaf === null &&
  node.text.kind === 'none' &&
  !hasPaint(node.style) &&
  !isControl(node) &&
  !isRegionLandmark(node) &&
  !isUnitTag(node) &&
  declaredKind(node) === null;

/**
 * What a frame yields to: a control (an inline text link counts: alone in a
 * frame it is the whole item, not a word of a sentence) or a painted box,
 * visible, big enough to be a candidate, and showing something.
 */
function carriesItem(logical: LogicalTree, node: NodeRecord, settings: EngineSettings): boolean {
  if (node.hidden !== undefined || node.rect[2] * node.rect[3] < settings.minCandidateArea) return false;
  const showsSomething =
    node.text.kind !== 'none' || node.leaf !== null || logical.childrenOf(node.id).length > 0;
  return showsSomething && (isControl(node) || hasPaint(node.style));
}

const isControl = (node: NodeRecord): boolean =>
  node.leaf === 'input' || (node.role !== null && INTERACTIVE_ROLES.has(node.role));
