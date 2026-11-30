import type { InventoryEntry } from '@component-atlas/inventory';
import type { Atom } from '@component-atlas/schema';

/** One instance a thumbnail may be taken of, with the atom the thumbnail will belong to. */
export interface Candidate {
  readonly node: number;
  readonly atomId: string;
}

/**
 * What one thumbnail stands for: a variant of a listed component. The
 * component shows its default variant's thumbnail (or another's until that
 * one is captured), the detail view each variant's own.
 */
export interface CaptureSubject {
  /** The variant's id: unique across the inventory, since every atom is in one variant. */
  readonly key: string;
  readonly componentId: string;
  /** Satisfied once any of these atoms has a thumbnail. */
  readonly atoms: readonly string[];
  /** Its first instances, in document order. */
  readonly candidates: readonly Candidate[];
}

/** Which atom each instance node belongs to. */
export function atomsByNode(atoms: readonly Atom[]): ReadonlyMap<number, string> {
  const byNode = new Map<number, string>();
  for (const atom of atoms) for (const node of atom.instances) byNode.set(node, atom.id);
  return byNode;
}

/**
 * The subjects of the listed components: every variant of every component
 * the user has not hidden, the default variant first, each with at most
 * `perVariant` candidates.
 */
export function captureSubjects(
  entries: readonly InventoryEntry[],
  atomOf: ReadonlyMap<number, string>,
  perVariant: number,
): CaptureSubject[] {
  return entries
    .filter(({ marks }) => !marks.hidden)
    .flatMap(({ component }) =>
      component.variants.map((variant) => ({
        key: variant.id,
        componentId: component.id,
        atoms: variant.atoms,
        candidates: variant.instances.slice(0, perVariant).flatMap((node) => {
          const atomId = atomOf.get(node);
          return atomId === undefined ? [] : [{ node, atomId }];
        }),
      })),
    );
}
