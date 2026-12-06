import type { LogicalTree } from '../tree/logical-tree';
import { Nesting, type ClusterInstances } from './nesting';

/** What the standalone measure needs of a top-level component. */
export interface StandaloneInput extends ClusterInstances {
  /**
   * A landmark or an atomic unit (a control, a badge): reused on its own
   * wherever it sits (plan §6.7), so sitting once in a card is no sign of
   * being a piece of it.
   */
  readonly exempt: boolean;
}

/**
 * Per component, the share of its instances that show no sign of being a
 * piece of another component: 1 − the share that sit alone in the nearest
 * enclosing instance of another top-level component. The image header of an
 * issue card, the meta line of a story card, the title row of a chart card:
 * one per host, nowhere else. The parts rule folds such a cluster when one
 * cluster hosts it; when the host is itself split into several clusters
 * (cards in two layouts), the piece stays top-level, and this measure is
 * what tells it apart from a unit the page reuses. Several instances in one
 * host (items of a list, links of a footer) are what a component looks like.
 *
 * @param components the top-level components, the only hosts considered
 */
export function standaloneShares(components: readonly StandaloneInput[], logical: LogicalTree): number[] {
  const nesting = new Nesting(components, logical);
  return components.map((component, index) => {
    const total = component.instances.length;
    if (component.exempt || total === 0) return 1;
    const perHost = new Map<number, number>();
    for (const node of component.instances) {
      const host = nesting.hostsOf(node).find((h) => h.owner !== index);
      if (host) perHost.set(host.node, (perHost.get(host.node) ?? 0) + 1);
    }
    let alone = 0;
    for (const count of perHost.values()) if (count === 1) alone += 1;
    return 1 - alone / total;
  });
}
