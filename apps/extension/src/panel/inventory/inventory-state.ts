import type { Atom, HighlightGroup, HighlightLayer } from '@component-atlas/schema';
import { atomColour } from './colours';

/**
 * The inventory's UI state. Highlights are derived from it (see
 * `desiredHighlights`), never stored, so what the page shows always follows
 * what the panel shows.
 */
export interface InventoryState {
  query: string;
  /** Keyboard position in the visible (filtered) list. */
  cursor: number;
  /** Atom under the pointer: a transient outline. */
  hovered: string | null;
  /** Atom whose highlight is pinned: outlines with numbered badges. */
  pinned: string | null;
  /** Atom shown in the detail view. Opening an atom pins it. */
  open: string | null;
  xray: boolean;
}

export const INITIAL_INVENTORY: InventoryState = {
  query: '',
  cursor: 0,
  hovered: null,
  pinned: null,
  open: null,
  xray: false,
};

export type InventoryAction =
  | { type: 'search'; query: string }
  | { type: 'move'; by: number; visible: number }
  | { type: 'point'; index: number }
  | { type: 'hover'; atom: string | null }
  | { type: 'togglePin'; atom: string }
  | { type: 'open'; atom: string }
  | { type: 'close' }
  | { type: 'toggleXray' }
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
      return state.hovered === action.atom ? state : { ...state, hovered: action.atom };
    case 'togglePin':
      return { ...state, pinned: state.pinned === action.atom ? null : action.atom };
    case 'open':
      return { ...state, open: action.atom, pinned: action.atom, hovered: null };
    case 'close':
      return { ...state, open: null };
    case 'toggleXray':
      return { ...state, xray: !state.xray };
    case 'clear':
      return { ...state, open: null, pinned: null, hovered: null };
  }
}

/** An atom with what the inventory shows for it. `index` is its position in the analysis, which fixes its colour. */
export interface InventoryAtom {
  atom: Atom;
  index: number;
  colour: string;
}

export const toInventory = (atoms: readonly Atom[]): InventoryAtom[] =>
  atoms.map((atom, index) => ({ atom, index, colour: atomColour(index) }));

/**
 * Atoms matching every word of `query`, in the engine's order (most instances
 * first). Words match the structure descriptor, tag, role, class tokens and
 * scope ids, case-insensitively.
 */
export function filterInventory(atoms: readonly InventoryAtom[], query: string): InventoryAtom[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...atoms];
  return atoms.filter(({ atom }) => {
    const haystack = [atom.descriptor, atom.tag, atom.role ?? '', ...atom.classTokens, ...atom.scopeIds]
      .join(' ')
      .toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

export interface LayerHighlight {
  /** Identifies the content, so unchanged layers are not re-sent. */
  key: string;
  groups: HighlightGroup[];
}

const group = ({ atom, colour }: InventoryAtom): HighlightGroup => ({ colour, nodes: atom.instances });

/**
 * What each overlay layer should show for this state. X-ray outlines the
 * visible atoms, so a search narrows it too. Hovering the pinned atom adds
 * nothing: it is already outlined.
 */
export function desiredHighlights(
  state: InventoryState,
  atoms: readonly InventoryAtom[],
  visible: readonly InventoryAtom[],
): Record<HighlightLayer, LayerHighlight> {
  const byId = (id: string | null) => (id === null ? undefined : atoms.find(({ atom }) => atom.id === id));
  const single = (entry: InventoryAtom | undefined): LayerHighlight =>
    entry ? { key: entry.atom.id, groups: [group(entry)] } : { key: '', groups: [] };

  const hovered = state.hovered === state.pinned ? undefined : byId(state.hovered);
  return {
    hover: single(hovered),
    focus: single(byId(state.pinned)),
    xray: state.xray
      ? { key: `xray:${visible.map(({ atom }) => atom.id).join(',')}`, groups: visible.map(group) }
      : { key: '', groups: [] },
  };
}
