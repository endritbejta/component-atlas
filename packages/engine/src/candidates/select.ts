import { REJECTION_REASONS, type RejectionReason } from '@component-atlas/schema';
import type { EngineSettings } from '../config';
import type { LogicalTree } from '../tree/logical-tree';
import { framesIcon } from './graphics';
import { rejectionReason, type NodeFacts } from './rules';
import { isTextContent } from './text-content';
import { tightestBox } from './tightest-box';
import {
  fillsTextElement,
  holdsWords,
  isInLinkRun,
  isInsideTextEntry,
  isTextBlock,
  isTextLine,
  isTypesetBlock,
  surroundingTextLength,
} from './text-flow';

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
  // A frame's box is a descendant, so pre-order visits every frame before the box it yields to.
  const boxes = new Set<number>();
  const frames = new Set<number>();
  for (const id of logical.nodes) {
    if (boxes.has(id)) continue;
    if (frames.has(id)) {
      rejected.not_meaningful += 1;
      continue;
    }
    const reason = rejectionReason(nodeFacts(logical, id), settings);
    if (reason !== null) {
      rejected[reason] += 1;
      continue;
    }
    const tight = tightestBox(logical, id, settings);
    if (tight === null) {
      candidates.push(id);
      continue;
    }
    // A frame is not meaningful on its own; its box is a candidate whatever the rules said of it.
    rejected.not_meaningful += 1;
    for (const frame of tight.between) frames.add(frame);
    boxes.add(tight.node);
    candidates.push(tight.node);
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
    inLinkRun: isInLinkRun(logical.tree, outer),
    partCount: children.filter((child) => !isTextContent(logical, id, child)).length,
    subtreeSize: subtreeSize[outer] ?? 1,
    parent: parentNode
      ? {
          node: parentNode,
          childCount: logical.childrenOf(parentId).length,
          inLinkRun: isInLinkRun(logical.tree, parentId),
          holdsWords: holdsWords(logical.tree, parentId),
        }
      : null,
    surroundingText: surroundingTextLength(logical.tree, outer),
    textBlock: isTextBlock(logical.tree, id),
    textLine: isTextLine(logical.tree, id),
    typesetBlock: isTypesetBlock(logical.tree, id),
    enteredText: isInsideTextEntry(logical.tree, outer),
    fillsTextElement: fillsTextElement(logical.tree, id, logical.rectTolerancePx),
    framesIcon: framesIcon(logical, id),
    rectTolerancePx: logical.rectTolerancePx,
    setInLine: nodes[outer]?.style?.display.startsWith('inline') === true,
  };
}
