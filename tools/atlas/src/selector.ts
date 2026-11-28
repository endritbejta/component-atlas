import { classifyClass } from '@component-atlas/engine';
import type { NodeRecord } from '@component-atlas/schema';

/** Ancestors shown in a selector hint, the node included. */
const HINT_DEPTH = 4;

/**
 * A short CSS-like path to a node, for finding it in DevTools:
 * `ol.row > li.col-xs-6 > article.product_pod`. Each step shows the tag and
 * its first class that names something (human-written, BEM, CSS Modules);
 * utilities and hashes are skipped because they identify nothing. A hint,
 * not a unique selector: the node id is exact.
 */
export function selectorHint(nodes: readonly NodeRecord[], id: number): string {
  const steps: string[] = [];
  for (let node = nodes[id]; node && steps.length < HINT_DEPTH; node = nodes[node.parent]) {
    steps.unshift(step(node));
    if (node.tag === 'body') break;
  }
  return steps.join(' > ');
}

function step(node: NodeRecord): string {
  const named = node.classes.find((className) => classifyClass(className).facet.token !== undefined);
  return named ? `${node.tag}.${named}` : node.tag;
}
