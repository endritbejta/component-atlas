import type { InventoryEntry } from '@component-atlas/inventory';
import { useEffect, useMemo, useReducer, useState } from 'react';
import type { PageClient } from '../page-client';
import { HighlightSync } from './highlight-sync';
import {
  INITIAL_INVENTORY,
  desiredHighlights,
  inventoryReducer,
  listInventory,
  toInventory,
  type InventoryComponent,
} from './inventory-state';

/**
 * The inventory's state, plus the effect that mirrors it onto the page's
 * overlay. One instance per scan: the panel remounts it when a scan finishes.
 * `page` is null when nothing on the page can be outlined (a saved scan the
 * live page no longer matches): the state works the same, and draws nothing.
 */
export function useInventory(entries: readonly InventoryEntry[], page: PageClient | null) {
  const inventory = useMemo(() => toInventory(entries), [entries]);
  const [state, dispatch] = useReducer(inventoryReducer, INITIAL_INVENTORY);
  const { query, showHidden, showUnnamed } = state;
  const listing = useMemo(
    () => listInventory(inventory, { query, showHidden, showUnnamed }),
    [inventory, query, showHidden, showUnnamed],
  );
  const { visible } = listing;
  const [highlightError, setHighlightError] = useState<string | null>(null);

  const sync = useMemo(
    () =>
      page &&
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
    if (!sync) return;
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
      if (page?.connected) page.clear().catch(() => undefined); // best effort: the page may be gone already
    },
    [page],
  );

  const byId = (id: string | null): InventoryComponent | undefined =>
    id === null ? undefined : inventory.find(({ component }) => component.id === id);

  return {
    state,
    dispatch,
    inventory,
    listing,
    visible,
    openComponent: byId(state.open),
    cursorComponent: visible[state.cursor],
    highlightError,
  };
}
