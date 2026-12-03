import { INTERACTIVE_ROLES, type NodeRecord } from '@component-atlas/schema';
import { UNIT_TAGS } from '../config';
import { hasVisibleBox } from '../normalise/style-facts';
import type { LogicalTree } from '../tree/logical-tree';

/** A kept cluster as the containment rules see it. */
export interface ClusterInstances {
  /** Recorded instances: logical node ids, ascending. */
  readonly instances: readonly number[];
}

/**
 * How an instance sits in an enclosing instance (its host):
 * - `piece`: one piece of the host's content (the price in a card);
 * - `whole`: all the host holds, down a chain of single children (the link
 *   filling a nav `li`), so host and instance are one visible unit;
 * - `framed`: all the host holds, and the instance is the unit while the
 *   host is not: drawn as a box inside an unboxed host (a button alone in a
 *   form), or a declared unit tag (`article`) inside a generic one (a grid
 *   cell `li`). The host is only a frame. A list item is never a frame
 *   around a mere box (the painted link filling a nav `li`): the item is
 *   the unit the list declares, and the box is its face, so that fit is
 *   `whole`.
 */
export type Fit = 'piece' | 'whole' | 'framed';

export interface Host {
  readonly node: number;
  /** Index of the cluster the host instance belongs to. */
  readonly owner: number;
}

/** Containment between clusters' instances, read off the snapshot tree. */
export class Nesting {
  private readonly ownerOf = new Map<number, number>();

  constructor(
    clusters: readonly ClusterInstances[],
    private readonly logical: LogicalTree,
  ) {
    clusters.forEach((cluster, index) => {
      for (const node of cluster.instances) this.ownerOf.set(node, index);
    });
  }

  /** The instances of clusters that enclose `node`, nearest first. */
  hostsOf(node: number): Host[] {
    const { nodes } = this.logical.tree;
    const hosts: Host[] = [];
    for (let at = nodes[node]?.parent ?? -1; at !== -1; at = nodes[at]?.parent ?? -1) {
      const owner = this.ownerOf.get(at);
      if (owner !== undefined) hosts.push({ node: at, owner });
    }
    return hosts;
  }

  fit(host: number, node: number): Fit {
    if (!this.isWholeContent(host, node)) return 'piece';
    const { nodes } = this.logical.tree;
    const inner = nodes[node];
    const outer = nodes[host];
    if (!inner || !outer) return 'whole';
    if (isUnitTag(inner)) return isUnitTag(outer) ? 'whole' : 'framed';
    const boxed = hasVisibleBox(inner.style) && !hasVisibleBox(outer.style);
    return boxed && !isUnitHost(outer, inner) ? 'framed' : 'whole';
  }

  /** True when every logical node from `host` down to `node` has exactly one logical child. */
  private isWholeContent(host: number, node: number): boolean {
    const { nodes } = this.logical.tree;
    for (let at = nodes[node]?.parent ?? -1; at !== -1; at = nodes[at]?.parent ?? -1) {
      if (this.logical.logicalOf[at] !== at) continue; // a wrapper of the chain below: no logical node of its own
      if (this.logical.childrenOf(at).length !== 1) return false;
      if (at === host) return true;
    }
    return false;
  }
}

const isControl = (node: NodeRecord): boolean => node.role !== null && INTERACTIVE_ROLES.has(node.role);

/**
 * Hosts that are the unit around a mere box: a list item (the unit its list
 * declares) and a control (what the user clicks, its painted box its face).
 * A painted control inside one (a button wrapped in a bare link) is still
 * the unit itself.
 */
const isUnitHost = (host: NodeRecord, inner: NodeRecord): boolean =>
  host.role === 'listitem' || (isControl(host) && !isControl(inner));

/** Custom elements count as declared units: their tag is the component's own name. */
export const isUnitTag = (node: NodeRecord): boolean => UNIT_TAGS.has(node.tag) || node.tag.includes('-');
