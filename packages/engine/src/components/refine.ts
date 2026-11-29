import type { Atom, Component, Part } from '@component-atlas/schema';
import { compareStrings, type ExactAtom } from '../atoms/exact-atoms';
import type { EngineSettings } from '../config';
import type { Candidate } from '../fingerprint/fingerprint';
import { atomSimilarity, sharedValues } from '../similarity/atom-similarity';
import type { LogicalTree } from '../tree/logical-tree';
import type { AtomCluster } from './cluster-atoms';
import { confidence, consistency, support } from './confidence';
import { assignParts, type PartAssignment } from './parts';

export interface RefinedComponents {
  /** Top-level components, by instance count (descending), then id. */
  readonly components: readonly Component[];
  /** Atoms of the components and their parts, in atom order. */
  readonly atoms: readonly Atom[];
  readonly parts: number;
}

/**
 * Clusters → the inventory: keep clusters with enough instances (or a
 * landmark), fold parts into their parents (plan §6.7), score confidence
 * (§6.8) and shape everything as the schema's components and atoms.
 *
 * @param atoms every exact atom, in atom order: the order atoms are listed in
 */
export function refineComponents(
  clusters: readonly AtomCluster[],
  atoms: readonly ExactAtom[],
  logical: LogicalTree,
  settings: EngineSettings,
): RefinedComponents {
  const kept = clusters.filter(
    (cluster) => cluster.instanceCount >= settings.minComponentInstances || cluster.medoid.landmark,
  );
  const members = kept.map((cluster) => cluster.atoms.flatMap((atom) => atom.members));
  const { topLevel, partsOf } = assignParts(
    kept.map((cluster, index) => ({
      instances: (members[index] ?? []).map((member) => member.node).sort((a, b) => a - b),
      landmark: cluster.medoid.landmark,
      control: isMostlyControls(cluster.medoid),
    })),
    logical,
    settings.partContainment,
  );

  const byId = new Map(clusters.map((cluster) => [cluster.id, cluster]));
  const componentOfAtom = new Map<string, string>();
  const components = topLevel.map((index): Component => {
    const cluster = kept[index];
    if (!cluster) throw new RangeError(`No kept cluster ${index}`);
    const parts = (partsOf.get(index) ?? []).map((assignment) => toPart(assignment, kept));
    for (const atom of cluster.atoms) componentOfAtom.set(atom.id, cluster.id);
    for (const part of parts) for (const atom of part.atoms) componentOfAtom.set(atom, cluster.id);
    return toComponent(cluster, members[index] ?? [], parts, separation(cluster, byId, settings));
  });
  components.sort((a, b) => b.instanceCount - a.instanceCount || compareStrings(a.id, b.id));

  return {
    components,
    atoms: atoms.flatMap((atom) => {
      const component = componentOfAtom.get(atom.id);
      return component === undefined ? [] : [toAtom(atom, component)];
    }),
    parts: [...partsOf.values()].reduce((sum, parts) => sum + parts.length, 0),
  };
}

/** Members of one atom can differ in box styling the signature does not see (padding); the majority decides. */
const isMostlyControls = (atom: ExactAtom): boolean =>
  atom.members.filter((member) => member.control).length * 2 >= atom.members.length;

/** 1 − the highest similarity between this cluster's medoid and a blocking neighbour's; 1 without neighbours. */
function separation(
  cluster: AtomCluster,
  byId: ReadonlyMap<string, AtomCluster>,
  settings: EngineSettings,
): number {
  let closest = 0;
  for (const id of cluster.neighbours) {
    const other = byId.get(id);
    if (other)
      closest = Math.max(closest, atomSimilarity(cluster.medoidProfile, other.medoidProfile, settings));
  }
  return 1 - closest;
}

function toComponent(
  cluster: AtomCluster,
  members: readonly Candidate[],
  parts: Part[],
  separationScore: number,
): Component {
  const representative = firstMember(cluster.medoid);
  return {
    id: cluster.id,
    atoms: cluster.atoms.map((atom) => atom.id),
    descriptor: representative.descriptor,
    tag: representative.tag,
    role: representative.role,
    instanceCount: cluster.instanceCount,
    instances: members.map((member) => member.node).sort((a, b) => a - b),
    styleSignature: cluster.medoid.styleSignature,
    landmark: cluster.medoid.landmark,
    classTokens: sharedValues(members.map((member) => member.classes.tokens)),
    scopeIds: sharedValues(members.map((member) => member.classes.scopes)),
    confidence: confidence({
      cohesion: cluster.cohesion,
      support: support(cluster.instanceCount),
      separation: separationScore,
      consistency: consistency(
        members.map((member) => ({ context: member.context, scopes: member.classes.scopes })),
      ),
    }),
    parts: parts.sort((a, b) => b.instanceCount - a.instanceCount || compareStrings(a.id, b.id)),
  };
}

function toPart(assignment: PartAssignment, kept: readonly AtomCluster[]): Part {
  const cluster = kept[assignment.part];
  if (!cluster) throw new RangeError(`No kept cluster ${assignment.part}`);
  const nested = new Set(assignment.nested);
  const representative = firstMember(cluster.medoid);
  const instanceCount = cluster.atoms
    .flatMap((atom) => atom.members)
    .filter((member) => nested.has(member.node))
    .reduce((sum, member) => sum + 1 + member.omittedRepeats, 0);
  return {
    id: cluster.id,
    atoms: cluster.atoms.map((atom) => atom.id),
    descriptor: representative.descriptor,
    tag: representative.tag,
    role: representative.role,
    instanceCount,
    instances: [...assignment.nested],
    coverage: assignment.coverage,
    outside: assignment.outside,
  };
}

function toAtom(atom: ExactAtom, component: string): Atom {
  const first = firstMember(atom);
  return {
    id: atom.id,
    shapeHash: atom.shapeHash,
    styleSignature: atom.styleSignature,
    descriptor: first.descriptor,
    tag: first.tag,
    role: first.role,
    landmark: atom.landmark,
    instanceCount: atom.instanceCount,
    instances: atom.members.map((member) => member.node),
    classTokens: sharedValues(atom.members.map((member) => member.classes.tokens)),
    scopeIds: sharedValues(atom.members.map((member) => member.classes.scopes)),
    component,
  };
}

function firstMember(atom: ExactAtom): Candidate {
  const [first] = atom.members;
  if (!first) throw new RangeError(`Atom ${atom.id} has no members`);
  return first;
}
