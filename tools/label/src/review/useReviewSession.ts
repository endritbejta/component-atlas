import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { NodeBox, ReviewPageData, ReviewSaveBody } from '../../shared/protocol';
import { saveReview } from '../api';
import { withoutEmpty } from '../../shared/labels-reducer';
import { reviewReducer, type ReviewAction, type ReviewSession } from '../../shared/review-session';
import { historyOf, undoable } from '../state/undoable';

/** Quiet time after an edit before it is saved: a burst of keys is one write. */
const AUTOSAVE_DELAY_MS = 400;

export type SaveState =
  | { readonly kind: 'saved' }
  | { readonly kind: 'pending' }
  | { readonly kind: 'saving' }
  | { readonly kind: 'failed'; readonly message: string };

export interface ReviewSessionHandle {
  readonly session: ReviewSession;
  readonly dispatch: (action: ReviewAction) => void;
  readonly undo: () => void;
  readonly redo: () => void;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly saveState: SaveState;
  /** Saves now if anything is unsaved; resolves once the files are written (or the save failed). */
  readonly flush: () => Promise<void>;
  /** Boxes the page can draw: the page's, plus any an addition brought in. */
  readonly boxes: ReadonlyMap<number, NodeBox>;
  readonly addBoxes: (boxes: readonly NodeBox[]) => void;
}

const sessionHistory = undoable(reviewReducer);

const toBody = (session: ReviewSession): ReviewSaveBody => ({
  labels: withoutEmpty(session.labels),
  review: session.review,
  verdicts: session.verdicts,
});

const serialise = (session: ReviewSession): string => JSON.stringify(toBody(session));

/**
 * One page's review as an undoable value that saves itself after each
 * reviewer action. Opening a page writes nothing: the first save follows the
 * reviewer's first edit or decision. A save the server refuses (a label that
 * fails validation) leaves the edit on screen, marked unsaved, to undo or fix.
 */
export function useReviewSession(data: ReviewPageData): ReviewSessionHandle {
  const initial: ReviewSession = { labels: data.page.labels, review: data.review, verdicts: data.verdicts };
  const [history, dispatchHistory] = useReducer(sessionHistory, initial, historyOf);
  const session = history.present;
  const [savedAs, setSavedAs] = useState(() => serialise(initial));
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [boxes, setBoxes] = useState(() => new Map(data.page.boxes.map((box) => [box.node, box])));
  // Saves run one at a time, in order, so an older body never lands after a newer one.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(session);
  useEffect(() => {
    latest.current = session;
  }, [session]);

  const persist = useCallback((): Promise<void> => {
    queue.current = queue.current.then(async () => {
      const current = latest.current;
      setSaving(true);
      try {
        await saveReview(data.page.slug, toBody(current));
        setSavedAs(serialise(current));
        setFailure(null);
      } catch (error) {
        setFailure(error instanceof Error ? error.message : String(error));
      } finally {
        setSaving(false);
      }
    });
    return queue.current;
  }, [data.page.slug]);

  const dirty = serialise(session) !== savedAs;
  useEffect(() => {
    if (!dirty) return;
    const timer = window.setTimeout(() => void persist(), AUTOSAVE_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [session, dirty, persist]);
  const saveState: SaveState =
    failure !== null && dirty
      ? { kind: 'failed', message: failure }
      : saving
        ? { kind: 'saving' }
        : dirty
          ? { kind: 'pending' }
          : { kind: 'saved' };

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);

  const dispatch = useCallback((action: ReviewAction) => {
    dispatchHistory({ type: 'do', action });
  }, []);
  const addBoxes = useCallback((added: readonly NodeBox[]) => {
    setBoxes((current) => new Map([...current, ...added.map((box) => [box.node, box] as const)]));
  }, []);

  return {
    session,
    dispatch,
    undo: useCallback(() => {
      dispatchHistory({ type: 'undo' });
    }, []),
    redo: useCallback(() => {
      dispatchHistory({ type: 'redo' });
    }, []),
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    saveState,
    flush: useCallback(() => (dirty ? persist() : queue.current), [dirty, persist]),
    boxes,
    addBoxes,
  };
}
