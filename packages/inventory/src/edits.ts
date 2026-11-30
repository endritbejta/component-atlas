import type { Component, Part, Variant } from '@component-atlas/schema';
import { atomOf, mostFrequent, type AtomIndex } from './atom-index';
import { compareStrings, intersection } from './sets';

/**
 * Component transforms behind merge and split. A component's figures
 * (instances, counts, variants) are always recomputed from its member atoms,
 * which is how the engine builds them, so an edited component reads like an
 * engine one. What only the engine can compute (confidence, parts' coverage)
 * stays as the engine had it on the component that keeps its id.
 */

const byNode = (a: number, b: number) => a - b;

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

function figures(atoms: AtomIndex, ids: readonly string[]) {
  const members = ids.map((id) => atomOf(atoms, id));
  return {
    instanceCount: sum(members.map((atom) => atom.instanceCount)),
    instances: members.flatMap((atom) => atom.instances).sort(byNode),
  };
}

/** The variant over the atoms in `keep` only, or nothing when it has none of them. */
function restrictVariant(variant: Variant, keep: ReadonlySet<string>, atoms: AtomIndex): Variant[] {
  const ids = variant.atoms.filter((id) => keep.has(id));
  const [first] = ids;
  if (first === undefined) return [];
  // A variant is named after its most frequent atom, which comes first.
  return [{ ...variant, id: first, atoms: ids, ...figures(atoms, ids) }];
}

/** The component over a subset of its atoms, in the order given (medoid first). */
export function restrictComponent(component: Component, ids: readonly string[], atoms: AtomIndex): Component {
  const keep = new Set(ids);
  return {
    ...component,
    atoms: [...ids],
    ...figures(atoms, ids),
    variants: component.variants.flatMap((variant) => restrictVariant(variant, keep, atoms)),
  };
}

export interface SplitResult {
  /** The component without the split atoms: same id, medoid and engine figures. */
  readonly remaining: Component;
  /**
   * The new component. Its id is its most frequent atom's: an atom id, so as
   * stable across scans as an engine component's, and no other component's.
   */
  readonly split: Component;
}

/**
 * Splits `ids` off `component`. The caller has checked that they are member
 * atoms, that the medoid is not among them and that some atom stays.
 */
export function splitComponent(
  component: Component,
  ids: readonly string[],
  name: string,
  atoms: AtomIndex,
): SplitResult {
  const leaving = new Set(ids);
  const staying = component.atoms.filter((id) => !leaving.has(id));
  const moving = component.atoms.filter((id) => leaving.has(id));
  const medoidId = mostFrequent(atoms, moving);
  if (medoidId === undefined)
    throw new RangeError('splitComponent needs at least one member atom to split off');
  const medoid = atomOf(atoms, medoidId);
  const order = [medoidId, ...moving.filter((id) => id !== medoidId)];
  const members = order.map((id) => atomOf(atoms, id));

  return {
    remaining: restrictComponent(component, staying, atoms),
    split: {
      ...restrictComponent(component, order, atoms),
      id: medoidId,
      name,
      descriptor: medoid.descriptor,
      tag: medoid.tag,
      role: medoid.role,
      styleSignature: medoid.styleSignature,
      landmark: medoid.landmark,
      classTokens: intersection(members.map((atom) => atom.classTokens)),
      scopeIds: intersection(members.map((atom) => atom.scopeIds)),
      // Which parts sit inside which instances needs the page tree; the
      // engine's parts stay with the component they were found in.
      parts: [],
    },
  };
}

/**
 * A merged-in default look takes its old component's name (`PrimaryButton`),
 * so the merged component does not list two `default`s. Other labels already
 * say what sets them apart and stay. Relabelling only `default` keeps a merge
 * that is undone by a split and made again from drifting the labels.
 */
const relabel = (variant: Variant, from: string): Variant =>
  variant.differences.length === 0 && variant.label === DEFAULT_LABEL ? { ...variant, label: from } : variant;

/** The engine's label for a component's most common look. */
const DEFAULT_LABEL = 'default';

const byInstances = (a: Part, b: Part) => b.instanceCount - a.instanceCount || compareStrings(a.id, b.id);

/** `source` joins `target`, which keeps its id, medoid, name, category and confidence. */
export function mergeComponents(target: Component, source: Component): Component {
  const partIds = new Set(target.parts.map((part) => part.id));
  return {
    ...target,
    atoms: [...target.atoms, ...source.atoms],
    instanceCount: target.instanceCount + source.instanceCount,
    instances: [...target.instances, ...source.instances].sort(byNode),
    variants: [...target.variants, ...source.variants.map((variant) => relabel(variant, source.name))],
    landmark: target.landmark || source.landmark,
    classTokens: intersection([target.classTokens, source.classTokens]),
    scopeIds: intersection([target.scopeIds, source.scopeIds]),
    parts: [...target.parts, ...source.parts.filter((part) => !partIds.has(part.id))].sort(byInstances),
  };
}
