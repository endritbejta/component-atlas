import { REJECTION_REASONS, type RejectionReason } from '@component-atlas/schema';
import type { EngineSettings } from '../config';
import type { LogicalTree } from '../tree/logical-tree';
import { rejectionReason, type NodeFacts } from './rules';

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
  const node = logical.tree.nodes[id];
  if (!node) throw new RangeError(`No node ${id}`);
  const outer = logical.outerOf[id] ?? id;
  return {
    node,
    childCount: logical.childrenOf(id).length,
    subtreeSize: logical.tree.subtreeSize[outer] ?? 1,
  };
}
