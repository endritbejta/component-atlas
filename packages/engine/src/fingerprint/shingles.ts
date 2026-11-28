import { nodeLabel } from '../normalise/token';
import type { LogicalTree } from '../tree/logical-tree';

/**
 * Path shingles (plan §6.5): the set of root-relative label paths reaching at
 * most `depth` levels below the root, e.g. `article`, `article>img`,
 * `article>div>h3`, `article>div>span[price]`. Sets ignore order and
 * repetition, so a card with an optional badge still shares most of its
 * shingles with one without; Jaccard similarity and MinHash over them come
 * with approximate clustering. Sorted, so equal sets compare equal as arrays.
 */
export function pathShingles(logical: LogicalTree, root: number, depth: number): string[] {
  const shingles = new Set<string>();
  const visit = (id: number, path: string, remaining: number) => {
    shingles.add(path);
    if (remaining === 0) return;
    for (const child of logical.childrenOf(id)) {
      const node = logical.tree.nodes[child];
      if (node) visit(child, `${path}>${nodeLabel(node)}`, remaining - 1);
    }
  };
  const rootNode = logical.tree.nodes[root];
  if (rootNode) visit(root, nodeLabel(rootNode), depth);
  return [...shingles].sort();
}
