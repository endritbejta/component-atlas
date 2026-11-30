import type { Override } from '@component-atlas/schema';
import { indexAtoms } from './atom-index';
import { componentRef } from './component-ref';
import type { Inventory, InventoryEntry, OverrideOutcome } from './inventory';
import { toComponentName, uniqueName } from './names';

/**
 * Builds overrides from what the user does in the panel, checked against the
 * inventory they see. A rejected proposal says why in words the panel can
 * show; an accepted one is appended to the log and the log re-applied.
 */

export type ProposalRejection =
  'unknown_component' | 'invalid_name' | 'name_taken' | 'unchanged' | 'same_component' | 'split_invalid';

export type Proposal =
  | { readonly ok: true; readonly override: Override }
  | { readonly ok: false; readonly reason: ProposalRejection; readonly message: string };

const reject = (reason: ProposalRejection, message: string): Proposal => ({ ok: false, reason, message });

function entryOf(inventory: Inventory, id: string): InventoryEntry | undefined {
  return inventory.entries.find(({ component }) => component.id === id);
}

function refOf(inventory: Inventory, entry: InventoryEntry) {
  return componentRef(entry.component, indexAtoms(inventory.atoms));
}

const takenNames = (inventory: Inventory, except: string) =>
  new Set(inventory.entries.flatMap(({ component }) => (component.id === except ? [] : [component.name])));

export function proposeRename(inventory: Inventory, componentId: string, text: string): Proposal {
  const entry = entryOf(inventory, componentId);
  if (!entry) return reject('unknown_component', 'That component is no longer in the inventory.');
  const name = toComponentName(text);
  if (name === null)
    return reject('invalid_name', 'A name needs at least one letter (letters and digits, up to 64).');
  if (name === entry.component.name) return reject('unchanged', `It is already called ${name}.`);
  if (takenNames(inventory, componentId).has(name))
    return reject('name_taken', `Another component is already called ${name}.`);
  return { ok: true, override: { kind: 'rename', target: refOf(inventory, entry), name } };
}

export function proposeHide(inventory: Inventory, componentId: string): Proposal {
  const entry = entryOf(inventory, componentId);
  if (!entry) return reject('unknown_component', 'That component is no longer in the inventory.');
  if (entry.marks.hidden) return reject('unchanged', `${entry.component.name} is hidden already.`);
  return { ok: true, override: { kind: 'hide', target: refOf(inventory, entry) } };
}

/** `sourceId` joins `targetId`, which keeps its name. */
export function proposeMerge(inventory: Inventory, targetId: string, sourceId: string): Proposal {
  const target = entryOf(inventory, targetId);
  const source = entryOf(inventory, sourceId);
  if (!target || !source) return reject('unknown_component', 'That component is no longer in the inventory.');
  if (targetId === sourceId) return reject('same_component', 'A component cannot be merged with itself.');
  return {
    ok: true,
    override: { kind: 'merge', target: refOf(inventory, target), source: refOf(inventory, source) },
  };
}

/**
 * Splits member atoms (one atom, or a variant's atoms) off a component. The
 * new component is named after the component and what sets the atoms apart:
 * `Button` + variant `danger` → `ButtonDanger`, or `ButtonSplit` without one.
 */
export function proposeSplit(
  inventory: Inventory,
  componentId: string,
  atomIds: readonly string[],
): Proposal {
  const entry = entryOf(inventory, componentId);
  if (!entry) return reject('unknown_component', 'That component is no longer in the inventory.');
  const { component } = entry;
  const leaving = [...new Set(atomIds)];
  if (leaving.length === 0 || leaving.some((id) => !component.atoms.includes(id)))
    return reject('split_invalid', 'Only member atoms of the component can be split off.');
  if (leaving.includes(component.id))
    return reject('split_invalid', 'The medoid stays: it is what the component is. Split the others off.');
  if (leaving.length === component.atoms.length)
    return reject('split_invalid', 'Something has to stay in the component.');

  const variant = component.variants.find(({ atoms }) => atoms.includes(leaving[0] ?? ''));
  const suffix =
    (variant && variant.differences.length > 0 ? toComponentName(variant.label) : null) ?? 'Split';
  const name = uniqueName(
    toComponentName(`${component.name}${suffix}`) ?? 'Split',
    takenNames(inventory, ''),
  );
  return {
    ok: true,
    override: { kind: 'split', target: refOf(inventory, entry), atoms: leaving.sort(), name },
  };
}

/** The attached overrides that act on `componentId`, in log order: what un-hiding removes, for one. */
export const overridesOn = (inventory: Inventory, componentId: string): OverrideOutcome[] =>
  inventory.outcomes.filter((outcome) => outcome.status === 'attached' && outcome.component === componentId);
