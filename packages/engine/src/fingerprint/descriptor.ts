import { DESCRIPTOR_MAX_CHILDREN } from '../config';
import { nodeLabel } from '../normalise/token';
import type { LogicalTree } from '../tree/logical-tree';
import { runsOf, type ShapeHashes } from './shape-hash';

/**
 * Human-readable structure of a candidate, at the depth its shape hash sees:
 * `article(img, div(h3, span[price]), button)`, `ul(li+)`. Runs are grouped
 * the way the shape hash groups them, so the descriptor shows exactly what
 * the exact atom matched on. Deeper levels show as `(…)`; more than
 * DESCRIPTOR_MAX_CHILDREN child runs end in `…`.
 */
export function describeStructure(logical: LogicalTree, hashes: ShapeHashes, root: number): string {
  const describe = (id: number, remaining: number): string => {
    const node = logical.tree.nodes[id];
    const label = node ? nodeLabel(node) : '?';
    const children = logical.childrenOf(id);
    if (children.length === 0) return label;
    if (remaining === 0) return `${label}(…)`;

    const runs = runsOf(children.map((child) => hashes.at(child, remaining - 1)));
    const parts = runs.slice(0, DESCRIPTOR_MAX_CHILDREN).map((run) => {
      const first = children[run.start] ?? id;
      return describe(first, remaining - 1) + (run.length > 1 ? '+' : '');
    });
    if (runs.length > DESCRIPTOR_MAX_CHILDREN) parts.push('…');
    return `${label}(${parts.join(', ')})`;
  };
  return describe(root, hashes.depth);
}
