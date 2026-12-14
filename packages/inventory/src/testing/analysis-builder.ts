import {
  REJECTION_REASONS,
  type Atom,
  type Component,
  type ComponentCategory,
  type ConfidenceBand,
  type NameStrength,
  type PageAnalysis,
  type Variant,
} from '@component-atlas/schema';

/**
 * Small, valid PageAnalysis values for tests: components described by their
 * atoms, with ids derived from readable names, and every figure (instances,
 * counts, variants) computed the way the engine computes it.
 */

/** A readable name → a 16-hex-digit id (FNV-1a, 64 bits), the same every run. */
export function hex(name: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const char of name) {
    hash ^= BigInt(char.codePointAt(0) ?? 0);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, '0');
}

export interface AtomSpec {
  /** Readable name; the atom id is `hex(name)`. */
  readonly name: string;
  /** Readable shape name; atoms of one shape share a shape hash. Defaults to the atom's name. */
  readonly shape?: string;
  readonly style?: string;
  readonly instances: readonly number[];
  readonly classTokens?: readonly string[];
}

export interface ComponentSpec {
  readonly name: string;
  /** The medoid first. */
  readonly atoms: readonly AtomSpec[];
  /** Atom names per variant, the default first; by default one variant per atom. */
  readonly variants?: readonly (readonly string[])[];
  readonly tag?: string;
  readonly role?: string | null;
  readonly category?: ComponentCategory;
  readonly classTokens?: readonly string[];
  /** Defaults to High. */
  readonly band?: ConfidenceBand;
  /** How the name was found; defaults to a strong class rule. */
  readonly nameStrength?: NameStrength;
}

const byNode = (a: number, b: number) => a - b;

function toAtom(spec: AtomSpec, component: ComponentSpec, componentId: string): Atom {
  return {
    id: hex(spec.name),
    shapeHash: hex(`shape:${spec.shape ?? spec.name}`),
    styleSignature: spec.style ?? 'bg:fff fg:333',
    descriptor: `${component.tag ?? 'div'}(${spec.shape ?? spec.name})`,
    tag: component.tag ?? 'div',
    role: component.role ?? null,
    landmark: false,
    instanceCount: spec.instances.length,
    instances: [...spec.instances].sort(byNode),
    classTokens: [...(spec.classTokens ?? component.classTokens ?? [])].sort(),
    scopeIds: [],
    component: componentId,
  };
}

function toVariants(spec: ComponentSpec, atoms: ReadonlyMap<string, Atom>): Variant[] {
  const groups = spec.variants ?? spec.atoms.map(({ name }) => [name]);
  return groups.map((names, index) => {
    const members = names.map((name) => {
      const atom = atoms.get(name);
      if (!atom) throw new Error(`variant lists unknown atom ${name}`);
      return atom;
    });
    const label = index === 0 ? 'default' : `look ${names.join(' ')}`;
    return {
      id: members[0]?.id ?? hex(names.join()),
      label,
      differences: index === 0 ? [] : [label],
      atoms: members.map(({ id }) => id),
      instanceCount: members.reduce((total, atom) => total + atom.instanceCount, 0),
      instances: members.flatMap((atom) => atom.instances).sort(byNode),
    };
  });
}

function toComponent(spec: ComponentSpec): { component: Component; atoms: Atom[] } {
  const [medoid] = spec.atoms;
  if (!medoid) throw new Error(`${spec.name} needs an atom`);
  const id = hex(medoid.name);
  const atoms = spec.atoms.map((atom) => toAtom(atom, spec, id));
  const byName = new Map(atoms.map((atom, index) => [spec.atoms[index]?.name ?? '', atom]));
  const first = toAtom(medoid, spec, id);
  const component: Component = {
    id,
    atoms: atoms.map((atom) => atom.id),
    descriptor: first.descriptor,
    tag: first.tag,
    role: first.role,
    instanceCount: atoms.reduce((total, atom) => total + atom.instanceCount, 0),
    instances: atoms.flatMap((atom) => atom.instances).sort(byNode),
    name: spec.name,
    nameEvidence: {
      rule: 'class',
      strength: spec.nameStrength ?? 'strong',
      signal: `class "${spec.name.toLowerCase()}"`,
      qualifier: null,
    },
    category: spec.category ?? 'other',
    variants: toVariants(spec, byName),
    styleSignature: first.styleSignature,
    landmark: false,
    classTokens: [...(spec.classTokens ?? [])].sort(),
    scopeIds: [],
    confidence: {
      score: 0.8,
      band: spec.band ?? 'high',
      inputs: { cohesion: 1, support: 0.8, separation: 0.6, semantic: 1, consistency: 1 },
    },
    parts: [],
  };
  return { component, atoms };
}

/** An analysis of `components`, in the engine's order (most instances first, then id). */
export function buildAnalysis(components: readonly ComponentSpec[]): PageAnalysis {
  const built = components.map(toComponent);
  const sorted = built
    .map(({ component }) => component)
    .sort((a, b) => b.instanceCount - a.instanceCount || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const atoms = built.flatMap((entry) => entry.atoms);
  return {
    engineVersion: '0.3.0',
    counts: {
      nodes: 1000,
      logicalNodes: 900,
      candidates: atoms.reduce((total, atom) => total + atom.instanceCount, 0),
      groups: atoms.length,
      atoms: atoms.length,
      clusters: built.length,
      components: built.length,
      parts: 0,
      frames: 0,
    },
    rejected: Object.fromEntries(REJECTION_REASONS.map((reason) => [reason, 0])) as PageAnalysis['rejected'],
    timings: { tree: 1, candidates: 1, fingerprints: 1, atoms: 1, clustering: 1, refine: 1, total: 6 },
    components: sorted,
    atoms,
  };
}
