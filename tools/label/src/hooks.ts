import { useCallback, useEffect, useState } from 'react';
import type { NodeBox } from '../shared/protocol';
import { commandIn, type Shortcut } from './shortcuts';
import { boxesAt } from './state/geometry';

export interface ShortcutOptions<C extends string> {
  /** Commands that act even while a text field has focus (save, escape, undo). */
  readonly whileTyping?: readonly C[];
  /** Keys no shortcut claims (the editor's 1–9). */
  readonly onOther?: (event: KeyboardEvent) => void;
  /** Off while a dialog owns the keyboard. */
  readonly enabled?: boolean;
  /** Overrides the table lookup, for a view with an extra key or two outside the table. */
  readonly resolve?: (event: KeyboardEvent) => C | null;
}

/** One window key handler per view, driven by its shortcut table. */
export function useShortcuts<C extends string>(
  table: readonly Shortcut<C>[],
  run: (command: C) => void,
  options: ShortcutOptions<C> = {},
): void {
  const { whileTyping, onOther, enabled = true, resolve } = options;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      const command = resolve ? resolve(event) : commandIn(table, event);
      if (command === null) {
        if (!isTyping(event)) onOther?.(event);
        return;
      }
      // While typing, only the listed commands act; every other key is text.
      if (isTyping(event) && !(whileTyping ?? []).includes(command)) return;
      event.preventDefault();
      run(command);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [table, run, whileTyping, onOther, enabled, resolve]);
}

export const isTyping = (event: KeyboardEvent): boolean =>
  event.target instanceof HTMLElement &&
  (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) || event.target.isContentEditable);

const REVIEWER_KEY = 'atlas-labels.reviewer';

/** The reviewer's name, remembered per browser: it signs reviewed labels and name verdicts. */
export function useReviewer(): readonly [string, (name: string) => void] {
  const [reviewer, setReviewer] = useState(readReviewer);
  const update = (name: string) => {
    setReviewer(name);
    try {
      localStorage.setItem(REVIEWER_KEY, name);
    } catch {
      // storage blocked: keep the name for this session only
    }
  };
  return [reviewer, update];
}

function readReviewer(): string {
  try {
    return localStorage.getItem(REVIEWER_KEY) ?? '';
  } catch {
    return ''; // storage blocked: the name just is not remembered
  }
}

interface PointerStack {
  readonly boxes: readonly NodeBox[];
  /** Which of `boxes` (smallest first) is picked; widen and narrow move it. */
  readonly index: number;
}

export interface PointerHandle {
  /** The box a click acts on. */
  readonly hovered: NodeBox | null;
  readonly depth: { readonly index: number; readonly count: number };
  readonly point: (x: number, y: number) => void;
  readonly leave: () => void;
  readonly widen: () => void;
  readonly narrow: () => void;
  /** Points at one box, as go-to-node does. */
  readonly pin: (box: NodeBox) => void;
}

/** The boxes under the pointer, smallest first, and which one `[` and `]` have picked. */
export function usePointer(boxes: readonly NodeBox[]): PointerHandle {
  const [stack, setStack] = useState<PointerStack>({ boxes: [], index: 0 });
  const point = useCallback(
    (x: number, y: number) => {
      setStack((previous) => {
        const under = boxesAt(boxes, x, y);
        const same = under[0]?.node === previous.boxes[0]?.node;
        return { boxes: under, index: same ? Math.min(previous.index, under.length - 1) : 0 };
      });
    },
    [boxes],
  );
  return {
    hovered: stack.boxes[stack.index] ?? null,
    depth: { index: stack.index, count: stack.boxes.length },
    point,
    leave: useCallback(() => {
      setStack({ boxes: [], index: 0 });
    }, []),
    widen: useCallback(() => {
      setStack((s) => ({ ...s, index: Math.min(s.index + 1, s.boxes.length - 1) }));
    }, []),
    narrow: useCallback(() => {
      setStack((s) => ({ ...s, index: Math.max(s.index - 1, 0) }));
    }, []),
    pin: useCallback((box: NodeBox) => {
      setStack({ boxes: [box], index: 0 });
    }, []),
  };
}
