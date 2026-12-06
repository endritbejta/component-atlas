import type { LogicalTree } from '../tree/logical-tree';
import { Nesting, type ClusterInstances, type Fit } from './nesting';

/** What the parts rule needs to know of a kept cluster. */
export interface PartsInput extends ClusterInstances {
  readonly landmark: boolean;
  /** Reused on its own wherever it sits (see `Candidate.atomic`). */
  readonly atomic: boolean;
}

/** A cluster folded into a top-level one. */
export interface PartAssignment {
  /** Index of the folded cluster in the input. */
  readonly part: number;
  /** Its instances inside the parent's instances, ascending: the ones the part lists. */
  readonly nested: readonly number[];
  /** Instances outside every parent instance (at most 1 − `partContainment` of them): counted, not listed. */
  readonly outside: number;
  /** Share of the parent's instances that contain the part: 1 for a price, less for an optional badge. */
  readonly coverage: number;
}

export interface PartsResult {
  /** Indices of the clusters that stay top-level, ascending. */
  readonly topLevel: readonly number[];
  /** Parts of each top-level cluster, by its index; ordered by part index. */
  readonly partsOf: ReadonlyMap<number, readonly PartAssignment[]>;
}

/**
 * The parts rule (plan §6.7). Cluster X folds into cluster Y as a part when,
 * for at least `containment` of X's instances, an instance of Y encloses it,
 * and at least `containment` of those are the only X in their Y instance:
 * the price inside every product card. Parts of parts fold into the
 * top-level ancestor, so the inventory lists only reusable units.
 *
 * The boundary, what stays top-level:
 * - Landmarks, unless they sit inside another landmark (see `enclosingLandmark`).
 * - Genuinely standalone reuse: X also appears outside Y often enough to fail
 *   the containment share.
 * - Repeated children: several X per Y (nav items in a nav) are list items,
 *   a component of their own, not a part.
 * - A framed X: when X is the visible box, or the declared unit (`article`),
 *   and Y only a frame around it, X is the component, and folding it would
 *   hide it behind its container (`findFrames` drops such a Y).
 * - Atomic units (controls, icon links, badges, ratings), even once per card:
 *   they are reused on their own, as the plan says. Except when the unit
 *   is all its Y instance holds and Y is no mere frame (the link filling a
 *   nav `li`): then they are one visible unit, and the outer one, the unit
 *   the page repeats, stays.
 */
export function assignParts(
  clusters: readonly PartsInput[],
  logical: LogicalTree,
  containment: number,
): PartsResult {
  const nesting = new Nesting(clusters, logical);
  const parentOf = clusters.map((cluster, index) =>
    cluster.landmark
      ? enclosingLandmark(index, cluster, clusters, nesting, containment)
      : directParent(index, cluster, nesting, containment),
  );

  const topOf = (index: number): number => {
    let at = index;
    // A chain longer than the cluster count is a cycle (recursive markup); leave its members top-level.
    for (let steps = 0; steps <= clusters.length; steps++) {
      const parent = parentOf[at] ?? -1;
      if (parent === -1) return at;
      at = parent;
    }
    return index;
  };

  const topLevel: number[] = [];
  const partsOf = new Map<number, PartAssignment[]>();
  clusters.forEach((cluster, index) => {
    const top = topOf(index);
    const hosts = new Set<number>();
    const nested: number[] = [];
    if (top !== index) {
      for (const node of cluster.instances) {
        const host = nesting.hostsOf(node).find((candidate) => candidate.owner === top);
        if (!host) continue;
        hosts.add(host.node);
        nested.push(node);
      }
    }
    // Nothing nested is possible only with a containment share near 0: then there is nothing to fold.
    if (nested.length === 0) {
      topLevel.push(index);
      return;
    }
    const parts = partsOf.get(top) ?? [];
    parts.push({
      part: index,
      nested,
      outside: cluster.instances.length - nested.length,
      coverage: hosts.size / Math.max(1, clusters[top]?.instances.length ?? 1),
    });
    partsOf.set(top, parts);
  });

  return { topLevel, partsOf };
}

interface Tally {
  /** Instances of X with an instance of Y around them. */
  inside: number;
  /** Sum of their distances, counted in enclosing instances: the nearest Y wins. */
  distance: number;
  readonly fits: Record<Fit, number>;
  /** X instances per Y instance. */
  readonly perHost: Map<number, number>;
}

/** The nearest cluster X qualifies as a part of, or −1. */
function directParent(index: number, cluster: PartsInput, nesting: Nesting, containment: number): number {
  const total = cluster.instances.length;
  if (total === 0) return -1;

  const tallies = new Map<number, Tally>();
  for (const node of cluster.instances) {
    const seen = new Set<number>();
    nesting.hostsOf(node).forEach((host, distance) => {
      // Only the nearest instance of each enclosing cluster counts.
      if (host.owner === index || seen.has(host.owner)) return;
      seen.add(host.owner);
      const tally = tallies.get(host.owner) ?? {
        inside: 0,
        distance: 0,
        fits: { piece: 0, whole: 0, framed: 0 },
        perHost: new Map<number, number>(),
      };
      tally.inside += 1;
      tally.distance += distance;
      tally.fits[nesting.fit(host.node, node)] += 1;
      tally.perHost.set(host.node, (tally.perHost.get(host.node) ?? 0) + 1);
      tallies.set(host.owner, tally);
    });
  }

  let best = -1;
  let bestDistance = Infinity;
  for (const [owner, tally] of tallies) {
    if (!qualifies(cluster, tally, total, containment)) continue;
    const distance = tally.distance / tally.inside;
    if (distance < bestDistance || (distance === bestDistance && owner < best)) {
      best = owner;
      bestDistance = distance;
    }
  }
  return best;
}

function qualifies(cluster: PartsInput, tally: Tally, total: number, containment: number): boolean {
  const share = (count: number) => count / tally.inside;
  if (tally.inside / total < containment) return false;
  let solitary = 0;
  for (const count of tally.perHost.values()) if (count === 1) solitary += 1;
  if (share(solitary) < containment) return false;
  if (share(tally.fits.framed) >= containment) return false;
  return !cluster.atomic || share(tally.fits.whole) >= containment;
}

/**
 * The landmark cluster that encloses at least `containment` of a landmark's
 * instances, or −1. A landmark inside another is a region of it: the
 * header's navigation, the search box in a nav, the table of contents' list
 * inside its aside. The page reuses the outer region; listing both would
 * report the header twice, once as itself and once as its menu. A landmark
 * inside an ordinary component (a nav in a card) stays top-level.
 */
function enclosingLandmark(
  index: number,
  cluster: PartsInput,
  clusters: readonly PartsInput[],
  nesting: Nesting,
  containment: number,
): number {
  const total = cluster.instances.length;
  if (total === 0) return -1;
  const inside = new Map<number, number>();
  for (const node of cluster.instances) {
    const host = nesting.hostsOf(node).find((h) => h.owner !== index && clusters[h.owner]?.landmark);
    if (host) inside.set(host.owner, (inside.get(host.owner) ?? 0) + 1);
  }
  let best = -1;
  let bestCount = 0;
  // Map order is insertion order, so a tie keeps the landmark met first.
  for (const [owner, count] of inside) if (count > bestCount) [best, bestCount] = [owner, count];
  return bestCount / total >= containment ? best : -1;
}
