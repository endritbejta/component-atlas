import { pageAnalysisSchema, type Override } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { applyOverrides } from './apply-overrides';
import type { Inventory, LoggedOverride } from './inventory';
import { proposeHide, proposeMerge, proposeRename, proposeSplit, type Proposal } from './propose';
import { buildAnalysis, hex, type ComponentSpec } from './testing/analysis-builder';

const BUTTON: ComponentSpec = {
  name: 'Button',
  tag: 'button',
  classTokens: ['btn'],
  atoms: [
    { name: 'btn', shape: 'button', instances: [1, 2, 3, 4, 5, 6] },
    { name: 'btn-danger', shape: 'button', style: 'bg:f00', instances: [7, 8] },
    { name: 'btn-ghost', shape: 'button-icon', instances: [9] },
  ],
};
const CARD: ComponentSpec = {
  name: 'Card',
  tag: 'article',
  atoms: [
    { name: 'card', instances: [20, 21, 22] },
    { name: 'card-alt', instances: [23] },
  ],
};
const CHIP: ComponentSpec = { name: 'Chip', tag: 'span', atoms: [{ name: 'chip', instances: [30, 31] }] };

const page = () => buildAnalysis([BUTTON, CARD, CHIP]);

let nextId = 0;
const logged = (override: Override): LoggedOverride => ({ id: `o${++nextId}`, override });

/** The override of an accepted proposal; fails the test on a rejected one. */
function accepted(proposal: Proposal): Override {
  if (!proposal.ok) throw new Error(`proposal rejected: ${proposal.message}`);
  return proposal.override;
}

const entry = (inventory: Inventory, name: string) => {
  const found = inventory.entries.find(({ component }) => component.name === name);
  if (!found) throw new Error(`no component ${name}`);
  return found;
};

const names = (inventory: Inventory) => inventory.entries.map(({ component }) => component.name);

describe('applyOverrides', () => {
  it('lists the engine components as they are when the log is empty', () => {
    const analysis = page();
    const inventory = applyOverrides(analysis, []);
    expect(inventory.entries.map(({ component }) => component)).toEqual(analysis.components);
    expect(inventory.atoms).toEqual(analysis.atoms);
    expect(inventory.entries.every(({ marks }) => !marks.hidden && marks.renamedFrom === null)).toBe(true);
    expect(inventory.outcomes).toEqual([]);
  });

  it('builds analyses the schema accepts', () => {
    expect(() => pageAnalysisSchema.parse(page())).not.toThrow();
  });

  it('renames a component and remembers the engine name', () => {
    const base = applyOverrides(page(), []);
    const rename = logged(accepted(proposeRename(base, hex('card'), 'product tile')));
    const inventory = applyOverrides(page(), [rename]);

    expect(entry(inventory, 'ProductTile').marks.renamedFrom).toBe('Card');
    expect(inventory.outcomes).toEqual([
      { id: rename.id, override: rename.override, status: 'attached', component: hex('card'), via: 'id' },
    ]);
  });

  it('reports a rename to a name another component took since as unmatched', () => {
    const base = applyOverrides(page(), []);
    const rename = accepted(proposeRename(base, hex('card'), 'Tile'));
    // The page changed and the engine now calls the chip Tile.
    const rescan = buildAnalysis([BUTTON, CARD, { ...CHIP, name: 'Tile' }]);
    const inventory = applyOverrides(rescan, [logged(rename)]);

    expect(inventory.outcomes[0]).toMatchObject({ status: 'unmatched', reason: 'name_taken' });
    expect(names(inventory)).toContain('Card');
  });

  it('hides a component but keeps it in the entries, marked', () => {
    const base = applyOverrides(page(), []);
    const inventory = applyOverrides(page(), [logged(accepted(proposeHide(base, hex('chip'))))]);
    expect(entry(inventory, 'Chip').marks.hidden).toBe(true);
    expect(inventory.entries).toHaveLength(3);
  });

  it('merges one component into another, which keeps its id, name and medoid', () => {
    const base = applyOverrides(page(), []);
    const inventory = applyOverrides(page(), [
      logged(accepted(proposeMerge(base, hex('card'), hex('chip')))),
    ]);
    const card = entry(inventory, 'Card');

    expect(names(inventory)).toEqual(['Button', 'Card']);
    expect(card.component.id).toBe(hex('card'));
    expect(card.component.atoms).toEqual([hex('card'), hex('card-alt'), hex('chip')]);
    expect(card.component.instances).toEqual([20, 21, 22, 23, 30, 31]);
    expect(card.component.instanceCount).toBe(6);
    expect(card.component.variants.map(({ label }) => label)).toEqual(['default', 'look card-alt', 'Chip']);
    expect(card.marks.mergedFrom).toEqual(['Chip']);
    expect(inventory.atoms.find(({ id }) => id === hex('chip'))?.component).toBe(hex('card'));
  });

  it('splits a variant off into a component of its own, with its figures recomputed', () => {
    const base = applyOverrides(page(), []);
    const split = logged(accepted(proposeSplit(base, hex('btn'), [hex('btn-danger')])));
    const inventory = applyOverrides(page(), [split]);
    const button = entry(inventory, 'Button');
    const danger = entry(inventory, 'ButtonLookBtnDanger');

    expect(button.component.atoms).toEqual([hex('btn'), hex('btn-ghost')]);
    expect(button.component.instances).toEqual([1, 2, 3, 4, 5, 6, 9]);
    expect(button.component.variants).toHaveLength(2);
    expect(button.marks.splitInto).toEqual(['ButtonLookBtnDanger']);
    expect(danger.component).toMatchObject({
      id: hex('btn-danger'),
      atoms: [hex('btn-danger')],
      instances: [7, 8],
      instanceCount: 2,
      styleSignature: 'bg:f00',
      parts: [],
    });
    expect(danger.marks.splitFrom).toBe('Button');
    expect(inventory.atoms.find(({ id }) => id === hex('btn-danger'))?.component).toBe(hex('btn-danger'));
    expect(inventory.outcomes[0]).toMatchObject({ status: 'attached', component: hex('btn-danger') });
  });

  it('keeps chains of overrides working across a rescan: split, then rename what was split off', () => {
    const base = applyOverrides(page(), []);
    const split = logged(accepted(proposeSplit(base, hex('btn'), [hex('btn-danger')])));
    const afterSplit = applyOverrides(page(), [split]);
    const rename = logged(accepted(proposeRename(afterSplit, hex('btn-danger'), 'DangerButton')));

    const rescan = applyOverrides(page(), [split, rename]);
    expect(names(rescan).sort()).toEqual(['Button', 'Card', 'Chip', 'DangerButton']);
    expect(rescan.outcomes.map(({ status }) => status)).toEqual(['attached', 'attached']);
  });

  it('never changes its inputs', () => {
    const analysis = page();
    const before = JSON.parse(JSON.stringify(analysis)) as typeof analysis;
    const base = applyOverrides(analysis, []);
    const log = [
      logged(accepted(proposeMerge(base, hex('card'), hex('chip')))),
      logged(accepted(proposeSplit(base, hex('btn'), [hex('btn-ghost')]))),
      logged(accepted(proposeRename(base, hex('btn'), 'Action'))),
    ];
    const logBefore = JSON.parse(JSON.stringify(log)) as typeof log;
    applyOverrides(analysis, log);
    expect(analysis).toEqual(before);
    expect(log).toEqual(logBefore);
  });

  it('changes nothing for an override that already holds, even under a new id', () => {
    const base = applyOverrides(page(), []);
    const log = [
      logged(accepted(proposeMerge(base, hex('card'), hex('chip')))),
      logged(accepted(proposeSplit(base, hex('btn'), [hex('btn-danger')]))),
      logged(accepted(proposeRename(base, hex('btn'), 'Action'))),
      logged(accepted(proposeHide(base, hex('card')))),
    ];
    const once = applyOverrides(page(), log);
    const twice = applyOverrides(page(), [...log, ...log.map(({ override }) => logged(override))]);
    expect(twice.entries).toEqual(once.entries);
    expect(twice.outcomes.every(({ status }) => status === 'attached')).toBe(true);
  });
});

describe('re-attachment after a rescan', () => {
  const renameButton = () => {
    const base = applyOverrides(page(), []);
    return logged(accepted(proposeRename(base, hex('btn'), 'Action')));
  };

  it('follows the member atoms when the medoid moved', () => {
    // Clustering regrouped: the danger look is now the medoid, so the id changed.
    const moved: ComponentSpec = {
      ...BUTTON,
      atoms: [BUTTON.atoms[1], BUTTON.atoms[0], BUTTON.atoms[2]] as ComponentSpec['atoms'],
    };
    const inventory = applyOverrides(buildAnalysis([moved, CARD, CHIP]), [renameButton()]);
    expect(inventory.outcomes[0]).toMatchObject({
      status: 'attached',
      via: 'atoms',
      component: hex('btn-danger'),
    });
    expect(names(inventory)).toContain('Action');
  });

  it('follows the structural fingerprint when a style change gave every atom a new id', () => {
    const restyled: ComponentSpec = {
      ...BUTTON,
      atoms: BUTTON.atoms.map((atom) => ({ ...atom, name: `${atom.name}-v2`, style: 'bg:00f' })),
    };
    const inventory = applyOverrides(buildAnalysis([restyled, CARD, CHIP]), [renameButton()]);
    expect(inventory.outcomes[0]).toMatchObject({
      status: 'attached',
      via: 'fingerprint',
      component: hex('btn-v2'),
    });
  });

  it('reports the override as unmatched when nothing similar is left', () => {
    const inventory = applyOverrides(buildAnalysis([CARD, CHIP]), [renameButton()]);
    expect(inventory.outcomes[0]).toMatchObject({ status: 'unmatched', reason: 'target_missing' });
    expect(names(inventory)).toEqual(['Card', 'Chip']);
  });

  it('does not attach by fingerprint to a component with another root', () => {
    const asLinks: ComponentSpec = {
      ...BUTTON,
      tag: 'a',
      atoms: BUTTON.atoms.map((atom) => ({ ...atom, name: `${atom.name}-link` })),
    };
    const inventory = applyOverrides(buildAnalysis([asLinks, CARD, CHIP]), [renameButton()]);
    expect(inventory.outcomes[0]).toMatchObject({ status: 'unmatched', reason: 'target_missing' });
  });

  it('falls back one to one: two lost components never attach to the same new one', () => {
    const left: ComponentSpec = {
      name: 'Left',
      tag: 'li',
      atoms: [{ name: 'left', shape: 'item', instances: [40, 41] }],
    };
    const right: ComponentSpec = {
      name: 'Right',
      tag: 'li',
      atoms: [{ name: 'right', shape: 'item', instances: [42, 43] }],
    };
    const base = applyOverrides(buildAnalysis([left, right]), []);
    const log = [
      logged(accepted(proposeRename(base, hex('left'), 'LeftItem'))),
      logged(accepted(proposeRename(base, hex('right'), 'RightItem'))),
    ];
    // Both restyled into one new atom of the same shape.
    const merged: ComponentSpec = {
      name: 'Item',
      tag: 'li',
      atoms: [{ name: 'item', shape: 'item', instances: [40, 41, 42, 43] }],
    };
    const inventory = applyOverrides(buildAnalysis([merged]), log);

    expect(inventory.outcomes.map(({ status }) => status)).toEqual(['attached', 'unmatched']);
    expect(names(inventory)).toEqual(['LeftItem']);
  });

  it('reports a split whose atoms are gone as unmatched, and a split of the medoid as invalid', () => {
    const base = applyOverrides(page(), []);
    const split = logged(accepted(proposeSplit(base, hex('btn'), [hex('btn-ghost')])));
    const withoutGhost: ComponentSpec = { ...BUTTON, atoms: BUTTON.atoms.slice(0, 2) };
    const rescan = applyOverrides(buildAnalysis([withoutGhost, CARD, CHIP]), [split]);
    expect(rescan.outcomes[0]).toMatchObject({ status: 'unmatched', reason: 'atoms_missing' });

    const medoid: Override = {
      ...split.override,
      kind: 'split',
      atoms: [hex('btn')],
      name: 'Lone',
    };
    const invalid = applyOverrides(page(), [logged(medoid)]);
    expect(invalid.outcomes[0]).toMatchObject({ status: 'unmatched', reason: 'split_invalid' });
  });

  it('reports a merge whose second component is gone as unmatched, naming the missing side', () => {
    const base = applyOverrides(page(), []);
    const merge = logged(accepted(proposeMerge(base, hex('card'), hex('chip'))));
    const inventory = applyOverrides(buildAnalysis([BUTTON, CARD]), [merge]);
    expect(inventory.outcomes[0]).toMatchObject({ status: 'unmatched', reason: 'source_missing' });
  });
});
