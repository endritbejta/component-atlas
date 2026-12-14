import {
  NO_MARKS,
  listSection,
  type ComponentMarks,
  type InventoryEntry,
  type ListSection,
} from '@component-atlas/inventory';
import type { Component, HighlightGroup, HighlightLayer } from '@component-atlas/schema';
import { componentColour } from './colours';

/**
 * The inventory's UI state. Highlights are derived from it (see
 * `desiredHighlights`), never stored, so what the page shows always follows
 * what the panel shows.
 */
export interface InventoryState {
  query: string;
  /** Keyboard position in the visible (filtered) list. */
  cursor: number;
  /** Component under the pointer: a transient outline. */
  hovered: string | null;
  /** Component whose highlight is pinned: outlines with numbered badges. */
  pinned: string | null;
  /** Component shown in the detail view. Opening a component pins it. */
  open: string | null;
  /** Variant of the open component whose instances alone are outlined; null outlines them all. */
  variant: string | null;
  xray: boolean;
  /** List the components the user hid ("not a component") too. */
  showHidden: boolean;
  /** Open the "Unnamed shapes" group (see `listSection`); a search opens it on its own. */
  showUnnamed: boolean;
}

export const INITIAL_INVENTORY: InventoryState = {
  query: '',
  cursor: 0,
  hovered: null,
  pinned: null,
  open: null,
  variant: null,
  xray: false,
  showHidden: false,
  showUnnamed: false,
};

export type InventoryAction =
  | { type: 'search'; query: string }
  | { type: 'move'; by: number; visible: number }
  | { type: 'point'; index: number }
  | { type: 'hover'; component: string | null }
  | { type: 'togglePin'; component: string }
  | { type: 'open'; component: string }
  | { type: 'close' }
  /** In the detail view: outline one variant's instances, or all again with the same variant or null. */
  | { type: 'selectVariant'; variant: string | null }
  | { type: 'toggleXray' }
  | { type: 'toggleHidden' }
  | { type: 'toggleUnnamed' }
  /** Esc: close the detail view and drop every highlight but X-ray, which has its own toggle. */
  | { type: 'clear' };

export function inventoryReducer(state: InventoryState, action: InventoryAction): InventoryState {
  switch (action.type) {
    case 'search':
      return { ...state, query: action.query, cursor: 0 };
    case 'move': {
      if (action.visible === 0) return state;
      const cursor = Math.min(action.visible - 1, Math.max(0, state.cursor + action.by));
      return cursor === state.cursor ? state : { ...state, cursor };
    }
    case 'point':
      return { ...state, cursor: action.index };
    case 'hover':
      return state.hovered === action.component ? state : { ...state, hovered: action.component };
    case 'togglePin':
      return { ...state, pinned: state.pinned === action.component ? null : action.component };
    case 'open':
      return { ...state, open: action.component, pinned: action.component, hovered: null, variant: null };
    case 'close':
      return { ...state, open: null, variant: null };
    case 'selectVariant':
      return { ...state, variant: state.variant === action.variant ? null : action.variant };
    case 'toggleXray':
      return { ...state, xray: !state.xray };
    case 'toggleHidden':
      return { ...state, showHidden: !state.showHidden, cursor: 0 };
    case 'toggleUnnamed':
      // Opening adds rows below the main list, so the cursor keeps its place; closing may take the
      // cursor's row away, so it starts over.
      return state.showUnnamed
        ? { ...state, showUnnamed: false, cursor: 0 }
        : { ...state, showUnnamed: true };
    case 'clear':
      return { ...state, open: null, pinned: null, hovered: null, variant: null };
  }
}

/**
 * A top-level component with what the inventory shows for it: the component
 * with the user's overrides applied, and what they changed. `index` is its
 * position in the inventory, which fixes its colour; `section` is where the
 * panel lists it by default.
 */
export interface InventoryComponent {
  component: Component;
  marks: ComponentMarks;
  index: number;
  colour: string;
  section: ListSection;
}

export const toInventory = (entries: readonly InventoryEntry[]): InventoryComponent[] =>
  entries.map(({ component, marks }, index) => ({
    component,
    marks,
    index,
    colour: componentColour(index),
    section: listSection(component, marks),
  }));

/** The engine's components as they stand, with no overrides: what tests and a fresh scan start from. */
export const asEntries = (components: readonly Component[]): InventoryEntry[] =>
  components.map((component) => ({ component, marks: NO_MARKS }));

/**
 * Components matching every word of `query`, in the engine's order (most
 * instances first). Words match the name, category, structure descriptor,
 * tag, role, class tokens and scope ids, case-insensitively. Hidden
 * components are left out unless `showHidden`.
 */
export function filterInventory(
  components: readonly InventoryComponent[],
  query: string,
  showHidden = false,
): InventoryComponent[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = showHidden ? [...components] : components.filter(({ marks }) => !marks.hidden);
  if (words.length === 0) return shown;
  return shown.filter(({ component }) => {
    const haystack = [
      component.name,
      component.category,
      component.descriptor,
      component.tag,
      component.role ?? '',
      ...component.classTokens,
      ...component.scopeIds,
    ]
      .join(' ')
      .toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

/** What the list shows: its components in order, and the "Unnamed shapes" group's state. */
export interface InventoryListing {
  /**
   * The listed components: the main list, then the unnamed group's when it
   * is open. The cursor, the keyboard and X-ray walk exactly these.
   */
  visible: InventoryComponent[];
  /** Components matching the search that are in the unnamed group, listed or not. */
  unnamed: number;
  /** Whether the unnamed group's components are listed: opened by the user, or reached by a search. */
  unnamedOpen: boolean;
}

/**
 * The list for this state. A component `listSection` puts in "Unnamed
 * shapes" is listed after the main list, and only once the group is open.
 * A search opens it, so a search still reaches every component. Nothing is
 * dropped: the group's count is always shown.
 */
export function listInventory(
  components: readonly InventoryComponent[],
  state: Pick<InventoryState, 'query' | 'showHidden' | 'showUnnamed'>,
): InventoryListing {
  const matched = filterInventory(components, state.query, state.showHidden);
  const main = matched.filter(({ section }) => section === 'main');
  const unnamed = matched.filter(({ section }) => section === 'unnamed');
  const unnamedOpen = state.showUnnamed || state.query.trim() !== '';
  return { visible: unnamedOpen ? [...main, ...unnamed] : main, unnamed: unnamed.length, unnamedOpen };
}

export interface LayerHighlight {
  /** Identifies the content, so unchanged layers are not re-sent. */
  key: string;
  groups: HighlightGroup[];
}

/** Every instance of the component, so the overlay outlines all of it, whichever atom an instance belongs to. */
const group = ({ component, colour }: InventoryComponent): HighlightGroup => ({
  colour,
  nodes: component.instances,
});

/** The pinned component's outline: one variant's instances when the detail view selects one. */
function focusGroup(entry: InventoryComponent, state: InventoryState): HighlightGroup {
  const variant =
    state.open === entry.component.id && state.variant !== null
      ? entry.component.variants.find(({ id }) => id === state.variant)
      : undefined;
  return variant ? { colour: entry.colour, nodes: variant.instances } : group(entry);
}

/**
 * What each overlay layer should show for this state. X-ray outlines the
 * visible components, so a search narrows it too. Hovering the pinned
 * component adds nothing: it is already outlined. A variant selected in the
 * detail view narrows the pinned outline to that variant's instances.
 */
export function desiredHighlights(
  state: InventoryState,
  components: readonly InventoryComponent[],
  visible: readonly InventoryComponent[],
): Record<HighlightLayer, LayerHighlight> {
  const byId = (id: string | null) =>
    id === null ? undefined : components.find(({ component }) => component.id === id);
  const single = (entry: InventoryComponent | undefined): LayerHighlight =>
    entry ? { key: entry.component.id, groups: [group(entry)] } : { key: '', groups: [] };

  const hovered = state.hovered === state.pinned ? undefined : byId(state.hovered);
  const pinned = byId(state.pinned);
  return {
    hover: single(hovered),
    focus: pinned
      ? { key: `${pinned.component.id}:${state.variant ?? ''}`, groups: [focusGroup(pinned, state)] }
      : { key: '', groups: [] },
    xray: state.xray
      ? { key: `xray:${visible.map(({ component }) => component.id).join(',')}`, groups: visible.map(group) }
      : { key: '', groups: [] },
  };
}
