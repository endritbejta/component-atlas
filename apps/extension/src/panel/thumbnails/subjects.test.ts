import { NO_MARKS, type InventoryEntry } from '@component-atlas/inventory';
import type { Atom, Component } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { atomsByNode, captureSubjects } from './subjects';
import type { ThumbnailState } from './thumbnail-session';
import { thumbnailView } from './thumbnail-view';

const atom = (id: string, instances: number[]) =>
  ({ id, instances }) as Pick<Atom, 'id' | 'instances'> as Atom;

const component = (id: string, variants: { id: string; atoms: string[]; instances: number[] }[]) =>
  ({
    id,
    atoms: variants.flatMap(({ atoms }) => atoms),
    variants: variants.map((variant) => ({
      ...variant,
      label: 'default',
      differences: [],
      instanceCount: 0,
    })),
  }) as Pick<Component, 'id' | 'atoms' | 'variants'> as Component;

describe('captureSubjects', () => {
  const atoms = [atom('a1', [1, 2, 3, 4]), atom('a2', [5]), atom('b1', [9])];
  const entries: InventoryEntry[] = [
    {
      component: component('card', [
        { id: 'a1', atoms: ['a1'], instances: [1, 2, 3, 4] },
        { id: 'a2', atoms: ['a2'], instances: [5] },
      ]),
      marks: NO_MARKS,
    },
    {
      component: component('chip', [{ id: 'b1', atoms: ['b1'], instances: [9] }]),
      marks: { ...NO_MARKS, hidden: true },
    },
  ];

  it('makes one subject per variant of every listed component, with its first instances and their atoms', () => {
    expect(captureSubjects(entries, atomsByNode(atoms), 3)).toEqual([
      {
        key: 'a1',
        componentId: 'card',
        atoms: ['a1'],
        candidates: [
          { node: 1, atomId: 'a1' },
          { node: 2, atomId: 'a1' },
          { node: 3, atomId: 'a1' },
        ],
      },
      { key: 'a2', componentId: 'card', atoms: ['a2'], candidates: [{ node: 5, atomId: 'a2' }] },
    ]);
  });
});

describe('thumbnailView', () => {
  const image = {
    atomId: 'a2',
    node: 5,
    width: 10,
    height: 10,
    partial: false,
    mime: 'image/webp',
    data: new Uint8Array([1]),
    capturedAt: 0,
  } as const;
  const state = (change: Partial<ThumbnailState> = {}): ThumbnailState => ({
    images: new Map(),
    gaps: new Map(),
    blocked: null,
    progress: null,
    captureAllReport: null,
    storageNote: null,
    ...change,
  });

  it('shows the first member atom with an image, whatever else holds', () => {
    const view = thumbnailView(
      ['a1', 'a2'],
      'a1',
      state({ images: new Map([['a2', image]]), blocked: 'no_access' }),
      true,
    );
    expect(view).toEqual({ kind: 'image', image });
  });

  it('says why there is none: saved scans have only what was stored, a block beats a subject’s own gap', () => {
    expect(thumbnailView(['a1'], 'a1', state(), false)).toEqual({ kind: 'gap', gap: 'not_captured' });
    expect(thumbnailView(['a1'], 'a1', state(), true)).toEqual({ kind: 'gap', gap: 'pending' });
    const gaps = new Map([['a1', 'not_on_page' as const]]);
    expect(thumbnailView(['a1'], 'a1', state({ gaps }), true)).toEqual({ kind: 'gap', gap: 'not_on_page' });
    expect(thumbnailView(['a1'], 'a1', state({ gaps, blocked: 'page_gone' }), true)).toEqual({
      kind: 'gap',
      gap: 'page_gone',
    });
  });
});
