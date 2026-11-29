import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useRef, type Dispatch } from 'react';
import { INVENTORY_OVERSCAN_ROWS, INVENTORY_ROW_HEIGHT_PX } from '../../config';
import { formatCount } from '../format';
import type { InventoryAction, InventoryAtom, InventoryState } from '../inventory/inventory-state';

interface InventoryViewProps {
  state: InventoryState;
  dispatch: Dispatch<InventoryAction>;
  visible: readonly InventoryAtom[];
  total: number;
  searchRef: React.RefObject<HTMLInputElement | null>;
}

/** Search, the X-ray toggle and the virtualised list of atoms, most instances first. */
export function InventoryView({ state, dispatch, visible, total, searchRef }: InventoryViewProps) {
  const listRef = useRef<HTMLDivElement>(null);
  // TanStack Virtual hands out new functions every render, so the React Compiler leaves this component alone.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: visible.length,
    getScrollElement: () => listRef.current,
    estimateSize: () => INVENTORY_ROW_HEIGHT_PX,
    overscan: INVENTORY_OVERSCAN_ROWS,
  });

  useEffect(() => {
    if (visible.length > 0) virtualizer.scrollToIndex(state.cursor, { align: 'auto' });
  }, [virtualizer, state.cursor, visible.length]);

  const activeId = visible[state.cursor] ? `atom-${visible[state.cursor]?.atom.id}` : undefined;

  return (
    <section className="inventory">
      <div className="inventory-bar">
        <input
          ref={searchRef}
          type="search"
          className="search"
          placeholder="Search components  /"
          aria-label="Search components"
          value={state.query}
          onChange={(event) => {
            dispatch({ type: 'search', query: event.target.value });
          }}
        />
        <button
          type="button"
          className={`toggle${state.xray ? ' on' : ''}`}
          aria-pressed={state.xray}
          title="Outline every component at once (x)"
          onClick={() => {
            dispatch({ type: 'toggleXray' });
          }}
        >
          X-ray
        </button>
      </div>
      <div className="list-head" aria-hidden="true">
        <span>
          {visible.length === total
            ? `${formatCount(total)} components`
            : `${formatCount(visible.length)} of ${formatCount(total)}`}
        </span>
        <span>instances</span>
      </div>
      <div
        ref={listRef}
        className="list"
        role="listbox"
        aria-label="Components"
        aria-activedescendant={activeId}
        tabIndex={0}
        data-testid="atom-list"
        onMouseLeave={() => {
          dispatch({ type: 'hover', atom: null });
        }}
      >
        {visible.length === 0 && <p className="empty">No components match “{state.query}”.</p>}
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
          {virtualizer.getVirtualItems().map((item) => {
            const entry = visible[item.index];
            if (!entry) return null;
            return (
              <AtomRow
                key={entry.atom.id}
                entry={entry}
                index={item.index}
                top={item.start}
                cursor={item.index === state.cursor}
                pinned={state.pinned === entry.atom.id}
                dispatch={dispatch}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}

interface AtomRowProps {
  entry: InventoryAtom;
  index: number;
  top: number;
  cursor: boolean;
  pinned: boolean;
  dispatch: Dispatch<InventoryAction>;
}

function AtomRow({ entry: { atom, colour }, index, top, cursor, pinned, dispatch }: AtomRowProps) {
  return (
    <div
      id={`atom-${atom.id}`}
      role="option"
      aria-selected={cursor}
      className={`row${cursor ? ' cursor' : ''}${pinned ? ' pinned' : ''}`}
      style={{ transform: `translateY(${top}px)`, height: INVENTORY_ROW_HEIGHT_PX }}
      data-testid="atom-row"
      data-atom-id={atom.id}
      onMouseEnter={() => {
        dispatch({ type: 'hover', atom: atom.id });
      }}
      onClick={() => {
        dispatch({ type: 'point', index });
        dispatch({ type: 'togglePin', atom: atom.id });
      }}
      onDoubleClick={() => {
        dispatch({ type: 'open', atom: atom.id });
      }}
    >
      <span className="swatch" style={{ background: colour }} />
      {/* The structure descriptor is the provisional name until naming rules land. */}
      <span className="descriptor" title={atom.descriptor}>
        {atom.descriptor}
      </span>
      <span className="tag">{atom.role ?? `<${atom.tag}>`}</span>
      {atom.landmark && <span className="pill">landmark</span>}
      <span className="count">{formatCount(atom.instanceCount)}</span>
      <button
        type="button"
        className="open"
        aria-label={`Open ${atom.descriptor}`}
        title="Details (Enter)"
        onClick={(event) => {
          event.stopPropagation();
          dispatch({ type: 'open', atom: atom.id });
        }}
      >
        ›
      </button>
    </div>
  );
}
