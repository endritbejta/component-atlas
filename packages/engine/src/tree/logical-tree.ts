import type { NodeRecord } from '@component-atlas/schema';
import { hasBoxStyle } from '../normalise/style-facts';
import type { SnapshotTree } from './snapshot-tree';

/**
 * The snapshot after wrapper collapsing (plan §6.2). A transparent wrapper
 * (one element child, the same rect, no box styling, no role) adds nothing a
 * user can see, so it and its child are one logical node. Without this, a
 * card rendered with one extra framework `<div>` would never match its twin.
 *
 * A chain of wrappers collapses into its innermost node, which carries the
 * token, style and children that define the component; the chain's outermost
 * node is kept too, because run counts (`repeatsOmitted`) sit on it.
 */
export interface LogicalTree {
  readonly tree: SnapshotTree;
  /** Ids of logical nodes (every node that is not a wrapper), ascending, so still pre-ordered. */
  readonly nodes: readonly number[];
  /** For every node id, the logical node it collapses into: itself unless it is a wrapper. */
  readonly logicalOf: Int32Array;
  /** For a logical node, the outermost wrapper of its chain: itself when it has none. */
  readonly outerOf: Int32Array;
  /** Logical children of a logical node, in document order. */
  childrenOf(id: number): readonly number[];
  /** Rects this close, in px, were treated as one box when collapsing wrappers. */
  readonly rectTolerancePx: number;
}

export function buildLogicalTree(tree: SnapshotTree, rectTolerancePx: number): LogicalTree {
  const { nodes, children } = tree;
  const count = nodes.length;
  const logicalOf = new Int32Array(count);
  const outerOf = new Int32Array(count);

  // Children have larger ids, so visiting ids in reverse resolves a child's chain before its parent's.
  for (let id = count - 1; id >= 0; id--) {
    const only = children[id]?.length === 1 ? children[id]?.[0] : undefined;
    const node = nodes[id];
    const child = only === undefined ? undefined : nodes[only];
    logicalOf[id] =
      node && child && isTransparentWrapper(node, child, rectTolerancePx)
        ? (logicalOf[child.id] ?? child.id)
        : id;
  }

  // Pre-order: an outer wrapper is seen before the inner nodes of its chain, so the first write wins.
  outerOf.fill(-1);
  for (let id = 0; id < count; id++) {
    const logical = logicalOf[id] ?? id;
    if (outerOf[logical] === -1) outerOf[logical] = id;
  }

  const logicalNodes: number[] = [];
  const logicalChildren = new Map<number, readonly number[]>();
  for (let id = 0; id < count; id++) {
    if (logicalOf[id] !== id) continue;
    logicalNodes.push(id);
    logicalChildren.set(
      id,
      (children[id] ?? []).map((child) => logicalOf[child] ?? child),
    );
  }

  return {
    tree,
    nodes: logicalNodes,
    logicalOf,
    outerOf,
    childrenOf: (id) => logicalChildren.get(id) ?? [],
    rectTolerancePx,
  };
}

/**
 * Exported for tests. Custom elements are never wrappers even when they look
 * like one: their tag is the best name a component has (plan §6.9, rule 2).
 */
export function isTransparentWrapper(node: NodeRecord, onlyChild: NodeRecord, tolerancePx: number): boolean {
  return (
    node.role === null &&
    node.leaf === null &&
    node.text.kind === 'none' &&
    !node.tag.includes('-') &&
    !hasBoxStyle(node.style) &&
    sameBox(node, onlyChild, tolerancePx)
  );
}

/** Two nodes drawn as one box: every rect edge within `tolerancePx`. */
export const sameBox = (a: NodeRecord, b: NodeRecord, tolerancePx: number): boolean =>
  a.rect.every((value, i) => Math.abs(value - (b.rect[i] ?? value)) <= tolerancePx);
