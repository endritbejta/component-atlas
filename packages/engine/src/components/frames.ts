import { INTERACTIVE_ROLES } from '@component-atlas/schema';
import type { LogicalTree } from '../tree/logical-tree';
import { Nesting, isUnitTag, type ClusterInstances } from './nesting';

export interface FrameInput extends ClusterInstances {
  readonly landmark: boolean;
}

/**
 * Clusters that are only frames around another cluster: by frame index, the
 * index of the cluster it frames. Y frames X when, for at least `containment`
 * of Y's instances, all Y holds is one X that is the visible or declared unit
 * (`framed`, see `Nesting.fit`): the unstyled grid cell around every product
 * `article`, the form around a lone button. Such a Y and its X are one thing
 * on screen; the parts rule already keeps X top-level, so listing Y as well
 * would report every card twice.
 *
 * A frame is a generic container. Landmarks never are; nor is an interactive
 * host (the link around a story card is what the user clicks); and a list
 * item yields only to a declared unit: around a mere box (a nav link with a
 * background) the `li` is the repeated unit the list declares.
 */
export function findFrames(
  clusters: readonly FrameInput[],
  logical: LogicalTree,
  containment: number,
): ReadonlyMap<number, number> {
  const nesting = new Nesting(clusters, logical);
  // framedBy[y] counts, per inner cluster x, the instances of y that hold an x as framed content.
  const framedBy = clusters.map(() => new Map<number, number>());
  clusters.forEach((cluster, inner) => {
    for (const node of cluster.instances) {
      const [nearest] = nesting.hostsOf(node);
      if (!nearest || nearest.owner === inner) continue;
      if (nesting.fit(nearest.node, node) !== 'framed' || hostIsTheUnit(logical, nearest.node, node))
        continue;
      const counts = framedBy[nearest.owner];
      counts?.set(inner, (counts.get(inner) ?? 0) + 1);
    }
  });

  const frames = new Map<number, number>();
  clusters.forEach((cluster, outer) => {
    if (cluster.landmark || cluster.instances.length === 0) return;
    let best = -1;
    let bestCount = 0;
    // Map order is insertion order, by inner index, so a tie keeps the lower index.
    for (const [inner, count] of framedBy[outer] ?? []) {
      if (count > bestCount) [best, bestCount] = [inner, count];
    }
    if (best !== -1 && bestCount / cluster.instances.length >= containment) frames.set(outer, best);
  });
  return frames;
}

function hostIsTheUnit(logical: LogicalTree, host: number, inner: number): boolean {
  const { nodes } = logical.tree;
  const role = nodes[host]?.role ?? null;
  if (role === null) return false;
  if (INTERACTIVE_ROLES.has(role)) return true;
  const innerNode = nodes[inner];
  return role === 'listitem' && innerNode !== undefined && !isUnitTag(innerNode);
}
