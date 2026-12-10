import { REJECTION_REASONS, type RejectionReason } from '@component-atlas/schema';
import type { EngineSettings } from '../config';
import type { LogicalTree } from '../tree/logical-tree';
import { framesIcon } from './graphics';
import { rejectionReason, type NodeFacts } from './rules';
import { isTextContent } from './text-content';
import { fillsTextElement, isTextBlock, isTextLine, surroundingTextLength } from './text-flow';

export interface CandidateSelection {
  /** Logical node ids that are candidates, ascending. */
  readonly candidates: readonly number[];
  /** Logical nodes rejected, by reason; every reason is present. */
  readonly rejected: Readonly<Record<RejectionReason, number>>;
}

export function selectCandidates(logical: LogicalTree, settings: EngineSettings): CandidateSelection {
  // fromEntries types its keys as string; the map over REJECTION_REASONS guarantees every reason is a key.
  const rejected = Object.fromEntries(REJECTION_REASONS.map((reason) => [reason, 0])) as Record<
    RejectionReason,
    number
  >;
  const candidates: number[] = [];
  for (const id of logical.nodes) {
    const reason = rejectionReason(nodeFacts(logical, id), settings);
    if (reason === null) candidates.push(id);
    else rejected[reason] += 1;
  }
  return { candidates, rejected };
}

export function nodeFacts(logical: LogicalTree, id: number): NodeFacts {
  const { nodes, subtreeSize } = logical.tree;
  const node = nodes[id];
  if (!node) throw new RangeError(`No node ${id}`);
  const outer = logical.outerOf[id] ?? id;
  const above = nodes[outer]?.parent ?? -1;
  const parentId = above === -1 ? -1 : (logical.logicalOf[above] ?? above);
  const parentNode = nodes[parentId];
  const children = logical.childrenOf(id);
  return {
    node,
    childCount: children.length,
    partCount: children.filter((child) => !isTextContent(logical, id, child)).length,
    subtreeSize: subtreeSize[outer] ?? 1,
    parent: parentNode ? { node: parentNode, childCount: logical.childrenOf(parentId).length } : null,
    surroundingText: surroundingTextLength(logical.tree, outer),
    textBlock: isTextBlock(logical.tree, id),
    textLine: isTextLine(logical.tree, id),
    fillsTextElement: fillsTextElement(logical.tree, id, logical.rectTolerancePx),
    framesIcon: framesIcon(logical, id),
    rectTolerancePx: logical.rectTolerancePx,
  };
}
