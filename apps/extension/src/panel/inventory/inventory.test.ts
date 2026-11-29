import type { Atom, HighlightGroup, HighlightLayer } from '@component-atlas/schema';
import { describe, expect, it, vi } from 'vitest';
import { atomColour } from './colours';
import { HighlightSync } from './highlight-sync';
import {
  INITIAL_INVENTORY,
  desiredHighlights,
  filterInventory,
  inventoryReducer,
  toInventory,
  type InventoryAction,
  type InventoryState,
} from './inventory-state';
import { summariseStyle } from './style-summary';

const atom = (id: string, descriptor: string, instances: number[], extra: Partial<Atom> = {}): Atom => ({
  id: id.padEnd(16, '0'),
  shapeHash: '0'.repeat(16),
  styleSignature: 'bg:fff fg:333 bd:box r:5-12 sh:1 fs:m fw:4 op:1',
  descriptor,
  tag: descriptor.split('(')[0] ?? 'div',
  role: null,
  landmark: false,
  instanceCount: instances.length,
  instances,
  classTokens: [],
  scopeIds: [],
  ...extra,
});

const ATOMS = toInventory([
  atom('a1', 'article(img, h3, span[price], button)', [10, 20, 30], { classTokens: ['product-card'] }),
  atom('a2', 'li(a)', [5, 6]),
  atom('a3', 'nav(ul(li+))', [2], { landmark: true, role: 'navigation' }),
]);
const idOf = (index: number) => ATOMS[index]?.atom.id ?? '';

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

  it('pins and unpins an atom with the same toggle', () => {
    const pinned = run({ type: 'togglePin', atom: idOf(0) });
    expect(pinned.pinned).toBe(idOf(0));
    expect(inventoryReducer(pinned, { type: 'togglePin', atom: idOf(0) }).pinned).toBeNull();
  });

  it('pins the atom it opens', () => {
    expect(run({ type: 'hover', atom: idOf(1) }, { type: 'open', atom: idOf(0) })).toMatchObject({
      open: idOf(0),
      pinned: idOf(0),
      hovered: null,
    });
  });

  it('clears the detail view and every highlight but X-ray on Esc', () => {
    const state = run(
      { type: 'toggleXray' },
      { type: 'open', atom: idOf(0) },
      { type: 'hover', atom: idOf(1) },
      { type: 'clear' },
    );

    expect(state).toMatchObject({ open: null, pinned: null, hovered: null, xray: true });
  });
});

describe('filterInventory', () => {
  it('keeps the engine order and matches every word against descriptor, tag, role and classes', () => {
    expect(filterInventory(ATOMS, '').map(({ index }) => index)).toEqual([0, 1, 2]);
    expect(filterInventory(ATOMS, 'PRICE button').map(({ index }) => index)).toEqual([0]);
    expect(filterInventory(ATOMS, 'product-card').map(({ index }) => index)).toEqual([0]);
    expect(filterInventory(ATOMS, 'navigation').map(({ index }) => index)).toEqual([2]);
    expect(filterInventory(ATOMS, 'li')).toHaveLength(2); // li(a) and nav(ul(li+))
  });
});

describe('desiredHighlights', () => {
  it('outlines the hovered atom on the hover layer and the pinned one on the focus layer', () => {
    const layers = desiredHighlights(
      run({ type: 'togglePin', atom: idOf(0) }, { type: 'hover', atom: idOf(1) }),
      ATOMS,
      ATOMS,
    );

    expect(layers.focus.groups).toEqual([{ colour: atomColour(0), nodes: [10, 20, 30] }]);
    expect(layers.hover.groups).toEqual([{ colour: atomColour(1), nodes: [5, 6] }]);
    expect(layers.xray.groups).toEqual([]);
  });

  it('adds no hover outline over the atom that is already pinned', () => {
    const layers = desiredHighlights(
      run({ type: 'togglePin', atom: idOf(0) }, { type: 'hover', atom: idOf(0) }),
      ATOMS,
      ATOMS,
    );

    expect(layers.hover.groups).toEqual([]);
  });

  it('X-rays the visible atoms, each in its own colour', () => {
    const visible = filterInventory(ATOMS, 'li');
    const layers = desiredHighlights(run({ type: 'toggleXray' }), ATOMS, visible);

    expect(layers.xray.groups.map(({ colour }) => colour)).toEqual([atomColour(1), atomColour(2)]);
  });
});

describe('atomColour', () => {
  it('gives the first atoms clearly different hex colours', () => {
    const colours = Array.from({ length: 24 }, (_, index) => atomColour(index));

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

  it('has nothing to say about an unstyled atom', () => {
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
