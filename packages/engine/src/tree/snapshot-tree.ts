import type { NodeRecord } from '@component-atlas/schema';
import { EngineError } from '../errors';

/** The snapshot's flat node list with the indexes every later stage needs. */
export interface SnapshotTree {
  readonly nodes: readonly NodeRecord[];
  /** Element children of each node, in document order. */
  readonly children: readonly (readonly number[])[];
  /** Elements in each node's subtree, the node included. */
  readonly subtreeSize: Int32Array;
}

/**
 * Indexes the node list in one forward pass, checking the invariants the rest
 * of the engine relies on: `id` is the index, and nodes are pre-ordered with
 * contiguous subtrees (each node's parent is still open on the ancestor stack).
 * A snapshot that passed `snapshotSchema` can still break these if it was
 * hand-edited or produced by a buggy extractor, and the failure would
 * otherwise surface as silently wrong groupings.
 */
export function buildSnapshotTree(nodes: readonly NodeRecord[]): SnapshotTree {
  const children: number[][] = nodes.map(() => []);
  const stack: number[] = [];

  nodes.forEach((node, index) => {
    if (node.id !== index) invalid(`node at index ${index} has id ${node.id}`);
    if (index === 0) {
      if (node.parent !== -1) invalid('the first node is not the root');
    } else {
      while (stack.length > 0 && stack[stack.length - 1] !== node.parent) stack.pop();
      if (stack.length === 0) invalid(`node ${index} does not follow its parent ${node.parent} in pre-order`);
      children[node.parent]?.push(index);
    }
    stack.push(index);
  });

  // Children have larger ids than their parent, so one reverse pass sums subtrees bottom-up.
  const subtreeSize = new Int32Array(nodes.length).fill(1);
  for (let id = nodes.length - 1; id > 0; id--) {
    const parent = nodes[id]?.parent ?? -1;
    subtreeSize[parent] = (subtreeSize[parent] ?? 0) + (subtreeSize[id] ?? 0);
  }

  return { nodes, children, subtreeSize };
}

function invalid(detail: string): never {
  throw new EngineError('invalid_snapshot', `Snapshot nodes are malformed: ${detail}.`);
}
