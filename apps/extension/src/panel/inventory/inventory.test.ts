import { NO_MARKS } from '@component-atlas/inventory';
import type { Component, HighlightGroup, HighlightLayer } from '@component-atlas/schema';
import { describe, expect, it, vi } from 'vitest';
import { componentColour } from './colours';
import { HighlightSync } from './highlight-sync';
import {
  INITIAL_INVENTORY,
  desiredHighlights,
  asEntries,
  filterInventory,
  inventoryReducer,
  listInventory,
  toInventory,
  type InventoryAction,
  type InventoryState,
} from './inventory-state';
import { summariseStyle } from './style-summary';

const component = (
  id: string,
  descriptor: string,
  instances: number[],
  extra: Partial<Component> = {},
): Component => ({
  id: id.padEnd(16, '0'),
  atoms: [id.padEnd(16, '0')],
  descriptor,
  tag: descriptor.split('(')[0] ?? 'div',
  role: null,
  instanceCount: instances.length,
  instances,
  name: 'Block',
  nameEvidence: { rule: 'structure', strength: 'fallback', signal: '<div>', qualifier: null },
  category: 'other',
  variants: [
    {
      id: id.padEnd(16, '0'),
      label: 'default',
      differences: [],
      atoms: [id.padEnd(16, '0')],
      instanceCount: instances.length,
      instances,
    },
  ],
  styleSignature: 'bg:fff fg:333 bd:box r:5-12 sh:1 fs:m fw:4 op:1',
  landmark: false,
  classTokens: [],
  scopeIds: [],
  confidence: {
    score: 0.9,
    band: 'high',
    inputs: { cohesion: 1, support: 1, separation: 0.7, semantic: 1, consistency: 1 },
  },
  parts: [],
  ...extra,
});

const COMPONENTS = toInventory(
  asEntries([
    // Two atoms (with and without a badge): the instances of both are the component's.
    component('a1', 'article(img, h3, span[price], button)', [10, 20, 30], {
      atoms: ['a1'.padEnd(16, '0'), 'b1'.padEnd(16, '0')],
      name: 'ProductCard',
      category: 'card',
      classTokens: ['product-card'],
      variants: [
        {
          id: 'a1'.padEnd(16, '0'),
          label: 'default',
          differences: [],
          atoms: ['a1'.padEnd(16, '0')],
          instanceCount: 2,
          instances: [10, 30],
        },
        {
          id: 'b1'.padEnd(16, '0'),
          label: '+ badge',
          differences: ['+ badge'],
          atoms: ['b1'.padEnd(16, '0')],
          instanceCount: 1,
          instances: [20],
        },
      ],
    }),
    component('a2', 'li(a)', [5, 6], { name: 'NavItem', category: 'navigation' }),
    component('a3', 'nav(ul(li+))', [2], {
      landmark: true,
      role: 'navigation',
      name: 'Navigation',
      category: 'navigation',
    }),
  ]),
);
const idOf = (index: number) => COMPONENTS[index]?.component.id ?? '';

const run = (...actions: InventoryAction[]): InventoryState =>
  actions.reduce(inventoryReducer, INITIAL_INVENTORY);

describe('inventoryReducer', () => {
  it('moves the cursor with j/k within the visible rows', () => {
    expect(run({ type: 'move', by: 1, visible: 3 }, { type: 'move', by: 1, visible: 3 }).cursor).toBe(2);
    expect(run({ type: 'move', by: 5, visible: 3 }).cursor).toBe(2);
    expect(run({ type: 'move', by: -1, visible: 3 }).cursor).toBe(0);
  });

  it('starts the cursor over when the search changes', () => {
    expect(run({ type: 'move', by: 2, visible: 3 }, { type: 'search', query: 'li' }).cursor).toBe(0);
  });

  it('pins and unpins a component with the same toggle', () => {
    const pinned = run({ type: 'togglePin', component: idOf(0) });
    expect(pinned.pinned).toBe(idOf(0));
    expect(inventoryReducer(pinned, { type: 'togglePin', component: idOf(0) }).pinned).toBeNull();
  });

  it('pins the component it opens', () => {
    expect(run({ type: 'hover', component: idOf(1) }, { type: 'open', component: idOf(0) })).toMatchObject({
      open: idOf(0),
      pinned: idOf(0),
      hovered: null,
    });
  });

  it('clears the detail view and every highlight but X-ray on Esc', () => {
    const state = run(
      { type: 'toggleXray' },
      { type: 'open', component: idOf(0) },
      { type: 'hover', component: idOf(1) },
      { type: 'clear' },
    );

    expect(state).toMatchObject({ open: null, pinned: null, hovered: null, xray: true });
  });

  it('selects a variant of the open component, deselects it with the same click and drops it on close', () => {
    const variant = COMPONENTS[0]?.component.variants[1]?.id ?? '';
    const selected = run({ type: 'open', component: idOf(0) }, { type: 'selectVariant', variant });
    expect(selected.variant).toBe(variant);
    expect(inventoryReducer(selected, { type: 'selectVariant', variant }).variant).toBeNull();
    expect(inventoryReducer(selected, { type: 'close' }).variant).toBeNull();
    expect(inventoryReducer(selected, { type: 'open', component: idOf(1) }).variant).toBeNull();
  });
});

describe('listInventory', () => {
  const medium = {
    score: 0.7,
    band: 'medium' as const,
    inputs: { cohesion: 1, support: 1, separation: 0.7, semantic: 0, consistency: 1 },
  };
  // A Medium component named from its structure alone: the "Unnamed shapes" group's.
  const shape = component('a4', 'div(div, div)', [40, 41], { confidence: medium });
  const named = component('a5', 'li(a)', [50, 51], {
    name: 'Tab',
    confidence: medium,
    nameEvidence: { rule: 'class', strength: 'strong', signal: 'class "tab"', qualifier: null },
  });
  const listed = toInventory(asEntries([shape, named]));
  const ids = (components: readonly { component: Component }[]) =>
    components.map(({ component: c }) => c.name);
  const closed = { query: '', showHidden: false, showUnnamed: false };

  it('lists unnamed shapes only once their group is open, and always counts them', () => {
    expect(listInventory(listed, closed)).toMatchObject({ unnamed: 1, unnamedOpen: false });
    expect(ids(listInventory(listed, closed).visible)).toEqual(['Tab']);
    expect(ids(listInventory(listed, { ...closed, showUnnamed: true }).visible)).toEqual(['Tab', 'Block']);
  });

  it('opens the group for a search, so a search reaches every component', () => {
    const found = listInventory(listed, { ...closed, query: 'div' });
    expect(found).toMatchObject({ unnamed: 1, unnamedOpen: true });
    expect(ids(found.visible)).toEqual(['Block']);
  });

  it('lists a component the user edited in the main list', () => {
    const renamed = toInventory([
      { component: { ...shape, name: 'Promo' }, marks: { ...NO_MARKS, renamedFrom: 'Block' } },
    ]);
    expect(listInventory(renamed, closed)).toMatchObject({ unnamed: 0 });
    expect(ids(listInventory(renamed, closed).visible)).toEqual(['Promo']);
  });

  it('keeps the group open across toggles of its own only', () => {
    const open = run({ type: 'toggleUnnamed' });
    expect(open.showUnnamed).toBe(true);
    expect(inventoryReducer(open, { type: 'search', query: 'x' }).showUnnamed).toBe(true);
    expect(inventoryReducer(open, { type: 'toggleUnnamed' }).showUnnamed).toBe(false);
  });

  it('keeps the cursor when the group opens, and starts it over when it closes', () => {
    const below = run({ type: 'move', by: 2, visible: 3 }, { type: 'toggleUnnamed' });
    expect(below.cursor).toBe(2);
    expect(inventoryReducer(below, { type: 'toggleUnnamed' }).cursor).toBe(0);
  });
});

describe('filterInventory', () => {
  it('matches the name and the category', () => {
    expect(filterInventory(COMPONENTS, 'productcard').map(({ index }) => index)).toEqual([0]);
    expect(filterInventory(COMPONENTS, 'card').map(({ index }) => index)).toEqual([0]);
    expect(filterInventory(COMPONENTS, 'navitem').map(({ index }) => index)).toEqual([1]);
  });

  it('keeps the engine order and matches every word against descriptor, tag, role and classes', () => {
    expect(filterInventory(COMPONENTS, '').map(({ index }) => index)).toEqual([0, 1, 2]);
    expect(filterInventory(COMPONENTS, 'PRICE button').map(({ index }) => index)).toEqual([0]);
    expect(filterInventory(COMPONENTS, 'product-card').map(({ index }) => index)).toEqual([0]);
    // The nav's role, and the nav item's category.
    expect(filterInventory(COMPONENTS, 'navigation').map(({ index }) => index)).toEqual([1, 2]);
    expect(filterInventory(COMPONENTS, 'li')).toHaveLength(2); // li(a) and nav(ul(li+))
  });
});

describe('desiredHighlights', () => {
  it('outlines every instance of the hovered component on the hover layer and the pinned one on focus', () => {
    const layers = desiredHighlights(
      run({ type: 'togglePin', component: idOf(0) }, { type: 'hover', component: idOf(1) }),
      COMPONENTS,
      COMPONENTS,
    );

    expect(layers.focus.groups).toEqual([{ colour: componentColour(0), nodes: [10, 20, 30] }]);
    expect(layers.hover.groups).toEqual([{ colour: componentColour(1), nodes: [5, 6] }]);
    expect(layers.xray.groups).toEqual([]);
  });

  it('outlines only the selected variant’s instances of the open component', () => {
    const variant = COMPONENTS[0]?.component.variants[1]?.id ?? '';
    const layers = desiredHighlights(
      run({ type: 'open', component: idOf(0) }, { type: 'selectVariant', variant }),
      COMPONENTS,
      COMPONENTS,
    );

    expect(layers.focus.groups).toEqual([{ colour: componentColour(0), nodes: [20] }]);
    expect(layers.focus.key).toContain(variant);
  });

  it('adds no hover outline over the component that is already pinned', () => {
    const layers = desiredHighlights(
      run({ type: 'togglePin', component: idOf(0) }, { type: 'hover', component: idOf(0) }),
      COMPONENTS,
      COMPONENTS,
    );

    expect(layers.hover.groups).toEqual([]);
  });

  it('X-rays the visible components, each in its own colour', () => {
    const visible = filterInventory(COMPONENTS, 'li');
    const layers = desiredHighlights(run({ type: 'toggleXray' }), COMPONENTS, visible);

    expect(layers.xray.groups.map(({ colour }) => colour)).toEqual([componentColour(1), componentColour(2)]);
  });
});

describe('componentColour', () => {
  it('gives the first components clearly different hex colours', () => {
    const colours = Array.from({ length: 24 }, (_, index) => componentColour(index));

    expect(new Set(colours).size).toBe(24);
    for (const colour of colours) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('summariseStyle', () => {
  it('labels each field of the signature and gives colours a swatch', () => {
    expect(summariseStyle('bg:fff fg:000/5 bd:box r:5-12 sh:1 fs:m fw:7 op:1')).toEqual([
      { label: 'Background', value: '#fff', swatch: '#fff' },
      { label: 'Text', value: '#000 at 50%', swatch: 'color-mix(in srgb, #000 50%, transparent)' },
      { label: 'Border', value: 'box' },
      { label: 'Radius', value: '5-12' },
      { label: 'Shadow', value: 'yes' },
      { label: 'Font size', value: 'm' },
      { label: 'Weight', value: 'bold' },
      { label: 'Opacity', value: 'opaque' },
    ]);
  });

  it('has nothing to say about an unstyled component', () => {
    expect(summariseStyle('unstyled')).toEqual([]);
  });
});

describe('HighlightSync', () => {
  /** A send whose calls stay pending until released, recording what was sent. */
  function deferredSend() {
    const sent: { layer: HighlightLayer; groups: HighlightGroup[] }[] = [];
    const pending: (() => void)[] = [];
    const send = vi.fn((layer: HighlightLayer, groups: HighlightGroup[]) => {
      sent.push({ layer, groups });
      return new Promise<{ missing: number[] }>((resolve) => {
        pending.push(() => {
          resolve({ missing: [] });
        });
      });
    });
    const releaseAll = async () => {
      while (pending.length) {
        pending.shift()?.();
        await Promise.resolve();
        await Promise.resolve();
      }
    };
    return { send, sent, releaseAll };
  }

  const hover = (id: string) => ({ key: id, groups: [{ colour: '#000000', nodes: [Number(id)] }] });

  it('sends only the latest wish once the request in flight settles', async () => {
    const { send, sent, releaseAll } = deferredSend();
    const sync = new HighlightSync(send, vi.fn());

    sync.set('hover', hover('1'));
    sync.set('hover', hover('2'));
    sync.set('hover', hover('3'));
    await releaseAll();

    expect(sent.map(({ groups }) => groups[0]?.nodes[0])).toEqual([1, 3]);
  });

  it('does not resend a layer whose content has not changed', async () => {
    const { send, releaseAll } = deferredSend();
    const sync = new HighlightSync(send, vi.fn());

    sync.set('focus', hover('1'));
    await releaseAll();
    sync.set('focus', hover('1'));
    await releaseAll();

    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps layers independent, so a hover never waits behind an X-ray', () => {
    const { send } = deferredSend();
    const sync = new HighlightSync(send, vi.fn());

    sync.set('xray', hover('1'));
    sync.set('hover', hover('2'));

    expect(send.mock.calls.map(([layer]) => layer)).toEqual(['xray', 'hover']);
  });

  it('reports a failed send and still sends the next wish', async () => {
    const onError = vi.fn();
    const send = vi.fn().mockRejectedValueOnce(new Error('stale')).mockResolvedValue({ missing: [] });
    const sync = new HighlightSync(send, onError);

    sync.set('focus', hover('1'));
    await vi.waitFor(() => {
      expect(onError).toHaveBeenCalledTimes(1);
    });
    sync.set('focus', hover('2'));

    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledTimes(2);
    });
  });
});
