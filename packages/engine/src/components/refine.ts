import type { Atom, Component, NameEvidence, Part, Variant } from '@component-atlas/schema';
import { compareStrings, type ExactAtom } from '../atoms/exact-atoms';
import type { EngineSettings } from '../config';
import type { Candidate } from '../fingerprint/fingerprint';
import { resolveNameCollisions, type NameDistinction } from '../naming/collisions';
import { nameSubject, type NameCandidate } from '../naming/rules';
import {
  buildSubject,
  nameTraits,
  textQualifier,
  namingPage,
  type NamingSubject,
  type PageGeometry,
} from '../naming/subject';
import { atomSimilarity, sharedValues, type AtomProfile } from '../similarity/atom-similarity';
import type { LogicalTree } from '../tree/logical-tree';
import { deriveVariants } from '../variants/derive';
import type { AtomCluster } from './cluster-atoms';
import { confidence, consistency, semanticScore, support } from './confidence';
import { findFrames } from './frames';
import { assignParts, type PartAssignment } from './parts';
import { standaloneShares } from './standalone';

export interface RefinedComponents {
  /** Top-level components, by instance count (descending), then id. */
  readonly components: readonly Component[];
  /** Atoms of the components and their parts, in atom order. */
  readonly atoms: readonly Atom[];
  readonly parts: number;
  /** Clusters dropped as mere frames around another cluster's instances. */
  readonly frames: number;
}

/**
 * Clusters → the inventory: keep clusters with enough instances (or a
 * landmark), drop mere frames around another cluster, fold parts into their
 * parents (plan §6.7), name and categorise (§6.9), split into variants
 * (§6.7), score confidence (§6.8), leave out components below
 * `minConfidence`, and shape everything as the schema's
 * components and atoms.
 *
 * @param atoms every exact atom, in atom order: the order atoms are listed in
 */
export function refineComponents(
  clusters: readonly AtomCluster[],
  atoms: readonly ExactAtom[],
  logical: LogicalTree,
  page: PageGeometry,
  settings: EngineSettings,
): RefinedComponents {
  const retained = clusters.filter(
    (cluster) => cluster.instanceCount >= settings.minComponentInstances || cluster.medoid.landmark,
  );
  const frames = findFrames(
    retained.map((cluster) => ({ instances: instancesOf(cluster), landmark: cluster.medoid.landmark })),
    logical,
    settings.partContainment,
  );
  const kept = retained.filter((_, index) => !frames.has(index));
  const { topLevel, partsOf } = assignParts(
    kept.map((cluster) => ({
      instances: instancesOf(cluster),
      landmark: cluster.medoid.landmark,
      atomic: isMostlyAtomic(cluster.medoid),
    })),
    logical,
    settings.partContainment,
  );

  const naming = namingPage(
    logical,
    page,
    atoms.flatMap((atom) => atom.members.flatMap((member) => member.classes.tokens)),
    settings.textNameConsensus,
  );
  const subjectOf = (cluster: AtomCluster): NamingSubject => buildSubject(subjectInput(cluster), naming);
  const topClusters = topLevel.map((index) => clusterAt(kept, index));
  const subjects = topClusters.map(subjectOf);
  const baseNames = subjects.map((subject) => nameSubject(subject));
  const names = resolveNameCollisions(
    topClusters.map((cluster, i) => ({
      id: cluster.id,
      instanceCount: cluster.instanceCount,
      firstNode: instancesOf(cluster)[0] ?? 0,
      name: baseNames[i]?.name ?? '',
      priority: baseNames[i]?.order ?? Number.MAX_SAFE_INTEGER,
      context: subjects[i]?.context ?? null,
      classTokens: subjects[i]?.classTokens ?? [],
      traits: subjects[i] ? nameTraits(subjects[i]) : [],
      area: subjects[i] ? subjects[i].root.rect[2] * subjects[i].root.rect[3] : 0,
      text: subjects[i] ? textQualifier(subjects[i]) : null,
    })),
  );

  const standalone = standaloneShares(
    topClusters.map((cluster) => ({
      instances: instancesOf(cluster),
      exempt: cluster.medoid.landmark || isMostlyAtomic(cluster.medoid),
    })),
    logical,
  );
  const byId = new Map(clusters.map((cluster) => [cluster.id, cluster]));
  const scored = topClusters.map((cluster, i): Component => {
    const base = baseNames[i];
    const resolved = names[i];
    if (!base || !resolved) throw new RangeError(`Component ${cluster.id} was not named`);
    const parts = (partsOf.get(topLevel[i] ?? -1) ?? []).map((assignment) =>
      toPart(assignment, kept, subjectOf),
    );
    return toComponent(cluster, parts, {
      name: resolved.name,
      category: base.category,
      evidence: evidenceOf(base, resolved.qualifier),
      distinction: resolved.distinction,
      separation: separation(cluster, byId, settings),
      standalone: standalone[i] ?? 1,
    });
  });
  // Names were settled among all components, so a cut never renames the ones it keeps.
  const components = scored
    .filter((component) => component.confidence.score >= settings.minConfidence)
    .sort((a, b) => b.instanceCount - a.instanceCount || compareStrings(a.id, b.id));

  const componentOfAtom = new Map<string, string>();
  for (const component of components) {
    for (const atom of component.atoms) componentOfAtom.set(atom, component.id);
    for (const part of component.parts)
      for (const atom of part.atoms) componentOfAtom.set(atom, component.id);
  }
  return {
    components,
    atoms: atoms.flatMap((atom) => {
      const component = componentOfAtom.get(atom.id);
      return component === undefined ? [] : [toAtom(atom, component)];
    }),
    parts: components.reduce((sum, component) => sum + component.parts.length, 0),
    frames: frames.size,
  };
}

/** Members of one atom can differ in box styling the signature does not see (padding); the majority decides. */
const isMostlyAtomic = (atom: ExactAtom): boolean =>
  atom.members.filter((member) => member.atomic !== null).length * 2 >= atom.members.length;

const membersOf = (cluster: AtomCluster): Candidate[] => cluster.atoms.flatMap((atom) => atom.members);

const instancesOf = (cluster: AtomCluster): number[] =>
  membersOf(cluster)
    .map((member) => member.node)
    .sort((a, b) => a - b);

/** Looks a member atom's profile up in the cluster that computed it. */
function profileIn(cluster: AtomCluster): (atom: ExactAtom) => AtomProfile {
  const byAtom = new Map(
    cluster.atoms.map((atom, i) => [atom, cluster.profiles[i] ?? cluster.medoidProfile]),
  );
  return (atom) => byAtom.get(atom) ?? cluster.medoidProfile;
}

function clusterAt(kept: readonly AtomCluster[], index: number): AtomCluster {
  const cluster = kept[index];
  if (!cluster) throw new RangeError(`No kept cluster ${index}`);
  return cluster;
}

/** The medoid atom's members come first, so the subject's representative is the medoid's first instance. */
function subjectInput(cluster: AtomCluster) {
  const members = membersOf(cluster);
  return {
    members,
    classTokens: sharedValues(members.map((member) => member.classes.tokens)),
    medoidClassTokens: sharedValues(cluster.medoid.members.map((member) => member.classes.tokens)),
    instanceCount: cluster.instanceCount,
  };
}

const evidenceOf = (base: NameCandidate, qualifier: string | null): NameEvidence => ({
  rule: base.rule,
  strength: base.strength,
  signal: base.signal,
  qualifier,
});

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

/** What `toComponent` needs beyond the cluster: its name and the page-level confidence evidence. */
interface ComponentFacts {
  readonly name: string;
  readonly category: Component['category'];
  readonly evidence: NameEvidence;
  readonly distinction: NameDistinction;
  readonly separation: number;
  readonly standalone: number;
}

function toComponent(cluster: AtomCluster, parts: Part[], facts: ComponentFacts): Component {
  const members = membersOf(cluster);
  const representative = firstMember(cluster.medoid);
  return {
    id: cluster.id,
    atoms: cluster.atoms.map((atom) => atom.id),
    descriptor: representative.descriptor,
    tag: representative.tag,
    role: representative.role,
    instanceCount: cluster.instanceCount,
    instances: instancesOf(cluster),
    name: facts.name,
    nameEvidence: facts.evidence,
    category: facts.category,
    variants: deriveVariants(cluster.atoms, profileIn(cluster)).map((variant): Variant => ({
      id: variant.atoms[0]?.id ?? cluster.id,
      label: variant.label,
      differences: [...variant.differences],
      atoms: variant.atoms.map((atom) => atom.id),
      instanceCount: variant.instanceCount,
      instances: variant.atoms.flatMap((atom) => atom.members.map((m) => m.node)).sort((a, b) => a - b),
    })),
    styleSignature: cluster.medoid.styleSignature,
    landmark: cluster.medoid.landmark,
    classTokens: sharedValues(members.map((member) => member.classes.tokens)),
    scopeIds: sharedValues(members.map((member) => member.classes.scopes)),
    confidence: confidence({
      cohesion: cluster.cohesion,
      support: support(cluster.instanceCount),
      separation: facts.separation,
      semantic: semanticScore(facts.evidence.strength, facts.distinction),
      consistency: consistency(
        members.map((member) => ({ context: member.context, scopes: member.classes.scopes })),
      ),
      standalone: facts.standalone,
    }),
    parts: parts.sort((a, b) => b.instanceCount - a.instanceCount || compareStrings(a.id, b.id)),
  };
}

function toPart(
  assignment: PartAssignment,
  kept: readonly AtomCluster[],
  subjectOf: (cluster: AtomCluster) => NamingSubject,
): Part {
  const cluster = clusterAt(kept, assignment.part);
  const nested = new Set(assignment.nested);
  const representative = firstMember(cluster.medoid);
  const instanceCount = membersOf(cluster)
    .filter((member) => nested.has(member.node))
    .reduce((sum, member) => sum + 1 + member.omittedRepeats, 0);
  const named = nameSubject(subjectOf(cluster));
  return {
    id: cluster.id,
    atoms: cluster.atoms.map((atom) => atom.id),
    descriptor: representative.descriptor,
    tag: representative.tag,
    role: representative.role,
    instanceCount,
    instances: [...assignment.nested],
    name: named.name,
    category: named.category,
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
