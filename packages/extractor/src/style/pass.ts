import type { SlicedWork } from '../slicing';
import type { Structure } from '../structure/walk';
import { needsStyle } from './select';
import { containingContentWidth, readStyleVector } from './style-vector';

/**
 * Pass 2: attaches a style vector to the nodes that need one (see needsStyle).
 * Mutates `structure.nodes` in place. Yields the number of nodes examined.
 * Returns how many nodes got a style vector.
 */
export function* applyStyles({ nodes, elements, hashes }: Structure, view: Window): SlicedWork<number> {
  const hashCounts = new Map<number, number>();
  for (const hash of hashes) hashCounts.set(hash, (hashCounts.get(hash) ?? 0) + 1);

  let styled = 0;
  for (let id = 0; id < nodes.length; id++) {
    const node = nodes[id];
    const element = elements[id];
    const hash = hashes[id];
    if (!node || !element || hash === undefined) throw new Error(`Pass 1 left node ${id} incomplete.`);

    if (needsStyle(node, element, (hashCounts.get(hash) ?? 0) > 1)) {
      const [, , width, height] = node.rect;
      node.style = readStyleVector(
        view.getComputedStyle(element),
        width,
        height,
        containingContentWidth(element, view),
      );
      styled++;
    }
    yield id + 1;
  }
  return styled;
}
