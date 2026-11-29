import { useEffect, type RefObject } from 'react';
import type { InventoryAction } from './inventory-state';

export interface ShortcutContext {
  dispatch: (action: InventoryAction) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  /** Rows currently listed: bounds for j/k. */
  visibleCount: number;
  /** Component id under the keyboard cursor. */
  cursorComponent: string | undefined;
  detailOpen: boolean;
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/**
 * Inventory keys, vim-style: `/` search, `j`/`k` (or arrows) move, `Enter`
 * opens, `h` toggles the highlight, `x` toggles X-ray, `Esc` clears. In the
 * search field, `Esc`, `Enter` and `↓` leave it for the list.
 */
export function useShortcuts({
  dispatch,
  searchRef,
  visibleCount,
  cursorComponent,
  detailOpen,
}: ShortcutContext) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target)) {
        const search = searchRef.current;
        if (search && event.target === search && ['Escape', 'Enter', 'ArrowDown'].includes(event.key)) {
          search.blur();
          event.preventDefault();
        }
        return;
      }

      const act = (action: InventoryAction | null) => {
        if (!action) return;
        event.preventDefault();
        dispatch(action);
      };
      switch (event.key) {
        case '/':
          event.preventDefault();
          searchRef.current?.focus();
          searchRef.current?.select();
          return;
        case 'Escape':
          act({ type: 'clear' });
          return;
        case 'x':
          act({ type: 'toggleXray' });
          return;
      }
      if (detailOpen) return;
      switch (event.key) {
        case 'j':
        case 'ArrowDown':
          act({ type: 'move', by: 1, visible: visibleCount });
          return;
        case 'k':
        case 'ArrowUp':
          act({ type: 'move', by: -1, visible: visibleCount });
          return;
        case 'Enter':
          act(cursorComponent ? { type: 'open', component: cursorComponent } : null);
          return;
        case 'h':
          act(cursorComponent ? { type: 'togglePin', component: cursorComponent } : null);
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [dispatch, searchRef, visibleCount, cursorComponent, detailOpen]);
}
