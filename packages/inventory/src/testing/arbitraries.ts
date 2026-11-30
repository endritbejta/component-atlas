import type { PageAnalysis } from '@component-atlas/schema';
import fc from 'fast-check';
import { applyOverrides } from '../apply-overrides';
import type { Inventory, LoggedOverride } from '../inventory';
import { proposeHide, proposeMerge, proposeRename, proposeSplit, type Proposal } from '../propose';
import type { ComponentSpec } from './analysis-builder';

/**
 * Random pages, random rescans of them and random user sessions on them, for
 * the override layer's properties.
 */

const atomShape = fc.record({
  instances: fc.integer({ min: 1, max: 4 }),
  shape: fc.constantFrom('a', 'b', 'c'),
  style: fc.constantFrom('bg:fff', 'bg:000'),
});
export const pageShape = fc.array(
  fc.record({
    tag: fc.constantFrom('div', 'li', 'button'),
    atoms: fc.array(atomShape, { minLength: 1, maxLength: 4 }),
  }),
  { minLength: 1, maxLength: 6 },
);
export type PageShape = typeof pageShape extends fc.Arbitrary<infer T> ? T : never;

/** How a rescan differs from the page the overrides were made on, per component. */
export const rescanShape = fc.array(fc.constantFrom('same', 'same', 'dropped', 'restyled', 'regrouped'), {
  minLength: 6,
  maxLength: 6,
});
export type Change = 'same' | 'dropped' | 'restyled' | 'regrouped';

export function specsOf(page: PageShape, changes: readonly Change[] = []): ComponentSpec[] {
  let node = 0;
  return page.flatMap((component, index) => {
    const change = changes[index] ?? 'same';
    const atoms = component.atoms.map((atom, at) => ({
      name: change === 'restyled' ? `c${index}-${at}-v2` : `c${index}-${at}`,
      shape: `${atom.shape}${index % 2}`,
      style: change === 'restyled' ? 'bg:f00' : atom.style,
      instances: Array.from({ length: atom.instances }, () => node++),
    }));
    if (change === 'dropped') return [];
    const ordered = change === 'regrouped' && atoms.length > 1 ? [...atoms.slice(1), atoms[0]] : atoms;
    return [{ name: `Comp${index}`, tag: component.tag, atoms: ordered as ComponentSpec['atoms'] }];
  });
}

export const actionShape = fc.record({
  kind: fc.constantFrom('rename', 'hide', 'merge', 'split'),
  a: fc.nat(),
  b: fc.nat(),
  name: fc.constantFrom('Alpha', 'Beta', 'Gamma', 'Comp0'),
});
export const sessionShape = fc.array(actionShape, { maxLength: 8 });
export type Action = typeof actionShape extends fc.Arbitrary<infer T> ? T : never;

function propose(inventory: Inventory, action: Action): Proposal | null {
  const { entries } = inventory;
  const target = entries[action.a % entries.length]?.component;
  const other = entries[action.b % entries.length]?.component;
  if (!target || !other) return null;
  switch (action.kind) {
    case 'rename':
      return proposeRename(inventory, target.id, action.name);
    case 'hide':
      return proposeHide(inventory, target.id);
    case 'merge':
      return proposeMerge(inventory, target.id, other.id);
    case 'split': {
      const atom = target.atoms[1 + (action.b % Math.max(1, target.atoms.length - 1))];
      return atom === undefined ? null : proposeSplit(inventory, target.id, [atom]);
    }
  }
}

/** The log a user builds by acting on what the panel shows them, one override at a time. */
export function session(analysis: PageAnalysis, actions: readonly Action[]): LoggedOverride[] {
  const log: LoggedOverride[] = [];
  for (const action of actions) {
    const proposal = propose(applyOverrides(analysis, log), action);
    if (proposal?.ok) log.push({ id: `o${log.length}`, override: proposal.override });
  }
  return log;
}
