import { useEffect, useMemo, useReducer, useState } from 'react';
import type { PageClient } from '../page-client';
import { HighlightSync } from './highlight-sync';
import {
  INITIAL_INVENTORY,
  desiredHighlights,
  filterInventory,
  inventoryReducer,
  toInventory,
  type InventoryComponent,
} from './inventory-state';
import type { Component } from '@component-atlas/schema';

/**
 * The inventory's state, plus the effect that mirrors it onto the page's
 * overlay. One instance per scan: the panel remounts it when a scan finishes.
 */
export function useInventory(components: readonly Component[], page: PageClient) {
  const inventory = useMemo(() => toInventory(components), [components]);
  const [state, dispatch] = useReducer(inventoryReducer, INITIAL_INVENTORY);
  const visible = useMemo(() => filterInventory(inventory, state.query), [inventory, state.query]);
  const [highlightError, setHighlightError] = useState<string | null>(null);

  const sync = useMemo(
    () =>
      new HighlightSync(
        (layer, groups) => page.highlight(layer, groups),
        (error) => {
          setHighlightError(error instanceof Error ? error.message : String(error));
        },
      ),
    [page],
  );

  const { hovered, pinned, open, variant, xray } = state;
  useEffect(() => {
    const layers = desiredHighlights(
      { ...INITIAL_INVENTORY, hovered, pinned, open, variant, xray },
      inventory,
      visible,
    );
    sync.set('xray', layers.xray);
    sync.set('focus', layers.focus);
    sync.set('hover', layers.hover);
  }, [sync, inventory, visible, hovered, pinned, open, variant, xray]);

  // Leaving the inventory (a new scan, the panel closing) takes its outlines with it.
  useEffect(
    () => () => {
      if (page.connected) page.clear().catch(() => undefined); // best effort: the page may be gone already
    },
    [page],
  );

  const byId = (id: string | null): InventoryComponent | undefined =>
    id === null ? undefined : inventory.find(({ component }) => component.id === id);

  return {
    state,
    dispatch,
    inventory,
    visible,
    openComponent: byId(state.open),
    cursorComponent: visible[state.cursor],
    highlightError,
  };
}
