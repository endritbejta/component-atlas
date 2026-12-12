/**
 * Undo and redo for any pure reducer: the history is a stack of whole states,
 * which is cheap because reducers share unchanged structure. An action the
 * reducer ignores (returns the same state) leaves no history entry, so undo
 * never steps through no-ops.
 */
export interface History<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
}

export type HistoryAction<T, A> =
  | { readonly type: 'do'; readonly action: A }
  | { readonly type: 'undo' }
  | { readonly type: 'redo' }
  /** Starts over from `present` with no history: a page was (re)loaded. */
  | { readonly type: 'reset'; readonly present: T };

/** Steps kept; a review session rarely needs more, and each is a shared-structure state. */
export const DEFAULT_HISTORY_LIMIT = 500;

export const historyOf = <T>(present: T): History<T> => ({ past: [], present, future: [] });

export function undoable<T, A>(
  reducer: (state: T, action: A) => T,
  limit: number = DEFAULT_HISTORY_LIMIT,
): (history: History<T>, action: HistoryAction<T, A>) => History<T> {
  return (history, action) => {
    switch (action.type) {
      case 'do': {
        const next = reducer(history.present, action.action);
        if (next === history.present) return history;
        return { past: [...history.past, history.present].slice(-limit), present: next, future: [] };
      }
      case 'undo': {
        const previous = history.past.at(-1);
        if (previous === undefined) return history;
        return {
          past: history.past.slice(0, -1),
          present: previous,
          future: [history.present, ...history.future],
        };
      }
      case 'redo': {
        const [next, ...rest] = history.future;
        if (next === undefined) return history;
        return { past: [...history.past, history.present], present: next, future: rest };
      }
      case 'reset':
        return historyOf(action.present);
    }
  };
}
