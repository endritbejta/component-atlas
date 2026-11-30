import type { Atom } from '@component-atlas/schema';
import { InventoryError } from './errors';
import { compareStrings } from './sets';

export type AtomIndex = ReadonlyMap<string, Atom>;

export const indexAtoms = (atoms: readonly Atom[]): AtomIndex =>
  new Map(atoms.map((atom) => [atom.id, atom]));

/** @throws InventoryError `invalid_analysis` when the analysis lists no such atom */
export function atomOf(atoms: AtomIndex, id: string): Atom {
  const atom = atoms.get(id);
  if (!atom)
    throw new InventoryError('invalid_analysis', `A component lists atom ${id}, which the analysis lacks.`);
  return atom;
}

/** The atom with the most instances, ties to the smaller id: how the engine orders atoms. */
export function mostFrequent(atoms: AtomIndex, ids: readonly string[]): string | undefined {
  return [...ids].sort(
    (a, b) => atomOf(atoms, b).instanceCount - atomOf(atoms, a).instanceCount || compareStrings(a, b),
  )[0];
}

/** The distinct shape hashes of `ids`, sorted: a component's structure without its style. */
export const shapesOf = (atoms: AtomIndex, ids: readonly string[]): string[] =>
  [...new Set(ids.map((id) => atomOf(atoms, id).shapeHash))].sort();
