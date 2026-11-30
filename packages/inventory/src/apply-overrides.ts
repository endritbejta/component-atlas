import type {
  Atom,
  Component,
  ComponentRef,
  Override,
  PageAnalysis,
  UnmatchedReason,
} from '@component-atlas/schema';
import { indexAtoms, type AtomIndex } from './atom-index';
import { mergeComponents, splitComponent } from './edits';
import {
  NO_MARKS,
  type ComponentMarks,
  type Inventory,
  type InventoryEntry,
  type LoggedOverride,
  type MatchTier,
  type OverrideOutcome,
} from './inventory';
import { uniqueName } from './names';
import { resolveRef, weakerTier } from './resolve';
import { compareStrings } from './sets';

/**
 * Applies the user's override log to an analysis: the inventory the panel
 * lists and exports contain. Pure and deterministic; neither input is changed.
 *
 * Overrides apply in log order, each to the inventory the ones before it left,
 * so a rename of a merged component or a split of a renamed one works as it
 * did when the user made it. Each override reports one outcome: attached (and
 * how it found its component) or unmatched (and why); none is dropped.
 *
 * Idempotent per override: an override is an event with an id, and an id
 * seen before in the log changes nothing and reports the outcome it had, so a
 * log delivered twice over gives what it gives once. An override whose result
 * already holds (a hide of a hidden component, a merge already made, a split
 * already made) attaches without changing anything either.
 */
export function applyOverrides(analysis: PageAnalysis, log: readonly LoggedOverride[]): Inventory {
  const working = new WorkingInventory(analysis);
  const seen = new Map<string, OverrideOutcome>();
  const outcomes = log.map((logged) => {
    const outcome = seen.get(logged.id) ?? working.apply(logged);
    seen.set(logged.id, outcome);
    return outcome;
  });
  return { engineVersion: analysis.engineVersion, ...working.finish(analysis.atoms), outcomes };
}

interface Slot {
  /**
   * Identity within one application. Component ids are not enough: a split
   * can hand out the id of a component merged away earlier, and the two are
   * different components.
   */
  readonly uid: number;
  readonly component: Component;
  /** `mergedFrom` is filled in by `finish`, from `merged`. */
  readonly marks: ComponentMarks;
  /** The components merged into this one, with the atoms they brought. */
  readonly merged: readonly { readonly name: string; readonly atoms: readonly string[] }[];
}

interface Resolved {
  /** Null when nothing matched: a ref that found nothing keeps finding nothing. */
  readonly uid: number | null;
  readonly via: MatchTier;
  /** The slot it was merged into, once it was. */
  readonly mergedInto: number | null;
}

type Applied = { component: string; via: MatchTier } | { reason: UnmatchedReason };

/** The inventory while a log is being applied. Mutable, but private to one applyOverrides call. */
class WorkingInventory {
  readonly #atoms: AtomIndex;
  /** Live slots by component id; ids are unique among live components. */
  readonly #slots = new Map<string, Slot>();
  #nextUid = 0;
  /**
   * Ref (by `refKey`) → the slot it resolved to. A ref resolves once per
   * application: every later override on it means that same component, or
   * nothing once that was merged away. This keeps the fallback tiers one to
   * one, and stops a later override's fallback landing on a component an
   * earlier one created.
   */
  readonly #resolved = new Map<string, Resolved>();

  constructor(analysis: PageAnalysis) {
    this.#atoms = indexAtoms(analysis.atoms);
    for (const component of analysis.components) this.#create(component, NO_MARKS);
  }

  apply({ id, override }: LoggedOverride): OverrideOutcome {
    const applied = this.#dispatch(override);
    return 'reason' in applied
      ? { id, override, status: 'unmatched', reason: applied.reason }
      : { id, override, status: 'attached', ...applied };
  }

  #dispatch(override: Override): Applied {
    switch (override.kind) {
      case 'rename':
        return this.#rename(override.target, override.name);
      case 'hide':
        return this.#hide(override.target);
      case 'merge':
        return this.#merge(override.target, override.source);
      case 'split':
        return this.#split(override.target, override.atoms, override.name);
    }
  }

  #resolve(ref: ComponentRef): { slot: Slot; via: MatchTier } | null {
    const key = refKey(ref);
    const earlier = this.#resolved.get(key);
    if (earlier) {
      if (earlier.uid === null) return null;
      // Merged away, unless a split has since made a component with exactly
      // its identity again (split, merge back, split): that is the same one.
      const slot = this.#live(earlier.uid) ?? this.#identical(key);
      if (!slot) return null;
      this.#resolved.set(key, { ...earlier, uid: slot.uid, mergedInto: null });
      return { slot, via: earlier.via };
    }

    const claimed = new Set([...this.#resolved.values()].flatMap(({ uid }) => (uid === null ? [] : [uid])));
    const candidates = [...this.#slots.values()];
    const match = resolveRef(
      ref,
      candidates.map(({ component }) => component),
      this.#atoms,
      (componentId) => {
        const slot = this.#slots.get(componentId);
        return slot !== undefined && !claimed.has(slot.uid);
      },
    );
    const slot = match && this.#slots.get(match.id);
    if (!match || !slot) {
      this.#resolved.set(key, { uid: null, via: 'id', mergedInto: null });
      return null;
    }
    this.#resolved.set(key, { uid: slot.uid, via: match.via, mergedInto: null });
    return { slot, via: match.via };
  }

  #rename(target: ComponentRef, name: string): Applied {
    const found = this.#resolve(target);
    if (!found) return { reason: 'target_missing' };
    const { slot, via } = found;
    const { component, marks } = slot;
    if (component.name !== name) {
      if (this.#names(component.id).has(name)) return { reason: 'name_taken' };
      this.#put({
        ...slot,
        component: { ...component, name },
        marks: { ...marks, renamedFrom: marks.renamedFrom ?? component.name },
      });
    }
    return { component: component.id, via };
  }

  #hide(target: ComponentRef): Applied {
    const found = this.#resolve(target);
    if (!found) return { reason: 'target_missing' };
    const { slot, via } = found;
    this.#put({ ...slot, marks: { ...slot.marks, hidden: true } });
    return { component: slot.component.id, via };
  }

  #merge(targetRef: ComponentRef, sourceRef: ComponentRef): Applied {
    const target = this.#resolve(targetRef);
    if (!target) return { reason: 'target_missing' };
    const kept = target.slot;
    const earlier = this.#resolved.get(refKey(sourceRef));
    const source = this.#resolve(sourceRef);
    if (!source) {
      return earlier?.mergedInto === kept.uid
        ? { component: kept.component.id, via: weakerTier(target.via, earlier.via) } // merged already
        : { reason: 'source_missing' };
    }
    const absorbed = source.slot;
    const via = weakerTier(target.via, source.via);
    if (absorbed.uid === kept.uid) return { reason: 'source_missing' };

    this.#slots.delete(absorbed.component.id);
    this.#retire(absorbed.uid, kept.uid);
    this.#put({
      ...kept,
      component: mergeComponents(kept.component, absorbed.component),
      merged: [
        ...kept.merged,
        { name: absorbed.component.name, atoms: absorbed.component.atoms },
        ...absorbed.merged,
      ],
    });
    return { component: kept.component.id, via };
  }

  #split(targetRef: ComponentRef, atomIds: readonly string[], name: string): Applied {
    const found = this.#resolve(targetRef);
    if (!found) return { reason: 'target_missing' };
    const { slot, via } = found;
    const { component } = slot;
    const leaving = atomIds.filter((id) => component.atoms.includes(id));

    if (leaving.length === 0) {
      const done = this.#splitAlreadyMade(atomIds);
      return done ? { component: done, via } : { reason: 'atoms_missing' };
    }
    if (leaving.includes(component.id) || leaving.length === component.atoms.length)
      return { reason: 'split_invalid' };

    const { remaining, split } = splitComponent(
      component,
      leaving,
      uniqueName(name, this.#names()),
      this.#atoms,
    );
    this.#put({
      ...slot,
      component: remaining,
      marks: { ...slot.marks, splitInto: withName(slot.marks.splitInto, split.name) },
    });
    this.#create(split, { ...NO_MARKS, splitFrom: component.name });
    return { component: split.id, via };
  }

  /** The split-off component that holds every one of `atomIds`: the split's result already holds. */
  #splitAlreadyMade(atomIds: readonly string[]): string | null {
    for (const { component, marks } of this.#slots.values()) {
      if (marks.splitFrom !== null && atomIds.every((id) => component.atoms.includes(id)))
        return component.id;
    }
    return null;
  }

  #live(uid: number): Slot | undefined {
    for (const slot of this.#slots.values()) if (slot.uid === uid) return slot;
    return undefined;
  }

  /** The live component whose identity is exactly `key`. */
  #identical(key: string): Slot | undefined {
    for (const slot of this.#slots.values()) if (componentKey(slot.component) === key) return slot;
    return undefined;
  }

  /** Every ref that meant `absorbed`, or a component merged into it, now means its merge into `kept`. */
  #retire(absorbed: number, kept: number): void {
    for (const [key, resolved] of this.#resolved) {
      if (resolved.uid === absorbed || resolved.mergedInto === absorbed)
        this.#resolved.set(key, { ...resolved, mergedInto: kept });
    }
  }

  #names(except?: string): Set<string> {
    const names = new Set<string>();
    for (const { component } of this.#slots.values()) if (component.id !== except) names.add(component.name);
    return names;
  }

  #create(component: Component, marks: ComponentMarks): void {
    this.#put({ uid: this.#nextUid++, component, marks, merged: [] });
  }

  #put(slot: Slot): void {
    this.#slots.set(slot.component.id, slot);
  }

  finish(atoms: readonly Atom[]): Pick<Inventory, 'entries' | 'atoms'> {
    const entries: InventoryEntry[] = [...this.#slots.values()]
      .map(({ component, marks, merged }) => ({
        component,
        marks: { ...marks, mergedFrom: stillMerged(component, merged) },
      }))
      .sort((a, b) => byInstances(a.component, b.component));
    const owner = new Map<string, string>();
    for (const { component } of entries) {
      for (const id of component.atoms) owner.set(id, component.id);
      for (const part of component.parts) for (const id of part.atoms) owner.set(id, component.id);
    }
    return {
      entries,
      atoms: atoms.map((atom) => {
        const component = owner.get(atom.id) ?? atom.component;
        return component === atom.component ? atom : { ...atom, component };
      }),
    };
  }
}

/**
 * Marks say what a component is now, not its history: a merged-in component
 * whose atoms have all been split out again is no longer listed.
 */
const stillMerged = (component: Component, merged: Slot['merged']): string[] =>
  merged
    .filter(({ atoms }) => atoms.some((id) => component.atoms.includes(id)))
    .reduce<string[]>((names, { name }) => withName(names, name), []);

const withName = (names: readonly string[], name: string): string[] =>
  names.includes(name) ? [...names] : [...names, name];

/**
 * A ref's identity within one application. Not the id alone: a split can hand
 * out the id of a component merged away earlier, and refs to the two mean
 * different components. Name and atoms tell them apart.
 */
const identity = (id: string, name: string, atoms: readonly string[]) =>
  `${id} ${name} ${[...atoms].sort().join(',')}`;
const refKey = (ref: ComponentRef): string => identity(ref.id, ref.name, ref.atoms);
const componentKey = (component: Component): string =>
  identity(component.id, component.name, component.atoms);

const byInstances = (a: Component, b: Component) =>
  b.instanceCount - a.instanceCount || compareStrings(a.id, b.id);
