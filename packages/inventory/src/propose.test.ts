import { describe, expect, it } from 'vitest';
import { applyOverrides } from './apply-overrides';
import { toComponentName, uniqueName } from './names';
import { proposeHide, proposeMerge, proposeRename, proposeSplit } from './propose';
import { buildAnalysis, hex } from './testing/analysis-builder';

const inventory = applyOverrides(
  buildAnalysis([
    {
      name: 'Button',
      tag: 'button',
      atoms: [
        { name: 'btn', instances: [1, 2, 3] },
        { name: 'btn-danger', instances: [4] },
      ],
    },
    { name: 'Card', atoms: [{ name: 'card', instances: [10, 11] }] },
  ]),
  [],
);

describe('toComponentName', () => {
  it.each([
    ['product card', 'ProductCard'],
    ['ProductCard', 'ProductCard'],
    ['productCard', 'ProductCard'],
    ['  card 2 ', 'Card2'],
    ['3col grid', 'ColGrid'],
    ['nav-item', 'NavItem'],
  ])('%j → %s', (text, name) => {
    expect(toComponentName(text)).toBe(name);
  });

  it.each(['', '   ', '42', '—'])('rejects %j', (text) => {
    expect(toComponentName(text)).toBeNull();
  });

  it('rejects names over the length limit', () => {
    expect(toComponentName('A'.repeat(65))).toBeNull();
  });
});

describe('uniqueName', () => {
  it('appends the first free ordinal', () => {
    expect(uniqueName('Card', new Set(['Button']))).toBe('Card');
    expect(uniqueName('Card', new Set(['Card', 'Card2']))).toBe('Card3');
  });
});

describe('proposals', () => {
  it('rejects a rename to a taken name, to the same name, or to nothing', () => {
    expect(proposeRename(inventory, hex('card'), 'button')).toMatchObject({
      ok: false,
      reason: 'name_taken',
    });
    expect(proposeRename(inventory, hex('card'), 'Card')).toMatchObject({ ok: false, reason: 'unchanged' });
    expect(proposeRename(inventory, hex('card'), '!!')).toMatchObject({ ok: false, reason: 'invalid_name' });
    expect(proposeRename(inventory, hex('nope'), 'X')).toMatchObject({
      ok: false,
      reason: 'unknown_component',
    });
  });

  it('captures the component’s identity in the override', () => {
    const proposal = proposeRename(inventory, hex('btn'), 'Action');
    expect(proposal).toMatchObject({
      ok: true,
      override: {
        kind: 'rename',
        name: 'Action',
        target: {
          id: hex('btn'),
          atoms: [hex('btn'), hex('btn-danger')].sort(),
          tag: 'button',
          name: 'Button',
        },
      },
    });
  });

  it('rejects merging a component with itself and hiding a hidden one', () => {
    expect(proposeMerge(inventory, hex('card'), hex('card'))).toMatchObject({
      ok: false,
      reason: 'same_component',
    });
    const hidden = applyOverrides(
      buildAnalysis([{ name: 'Card', atoms: [{ name: 'card', instances: [1, 2] }] }]),
      [
        {
          id: 'h',
          override: {
            kind: 'hide',
            target: {
              id: hex('card'),
              atoms: [hex('card')],
              shapes: [hex('shape:card')],
              tag: 'div',
              role: null,
              classTokens: [],
              name: 'Card',
            },
          },
        },
      ],
    );
    expect(proposeHide(hidden, hex('card'))).toMatchObject({ ok: false, reason: 'unchanged' });
  });

  it('keeps the medoid and at least one atom when splitting, and names the split after the variant', () => {
    expect(proposeSplit(inventory, hex('btn'), [hex('btn')])).toMatchObject({
      ok: false,
      reason: 'split_invalid',
    });
    expect(proposeSplit(inventory, hex('card'), [hex('card')])).toMatchObject({
      ok: false,
      reason: 'split_invalid',
    });
    expect(proposeSplit(inventory, hex('btn'), [hex('card')])).toMatchObject({
      ok: false,
      reason: 'split_invalid',
    });
    expect(proposeSplit(inventory, hex('btn'), [hex('btn-danger')])).toMatchObject({
      ok: true,
      override: { kind: 'split', atoms: [hex('btn-danger')], name: 'ButtonLookBtnDanger' },
    });
  });
});
