import type { Override, OverrideRecord } from '@component-atlas/schema';
import type { AtlasStore, PageIdentity } from '@component-atlas/storage';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { storageMessage } from './storage-message';

export interface OverridesController {
  /** The page's override log, oldest first; empty while it loads. */
  readonly log: readonly OverrideRecord[];
  readonly loaded: boolean;
  /** The last failure to read or write the log, in words. */
  readonly error: string | null;
  readonly add: (override: Override) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
  /** Removes the most recent override. */
  readonly undo: () => Promise<void>;
}

/** The override log of `page`, kept in the store and mirrored in state. */
export function useOverrides(store: AtlasStore, page: PageIdentity | null): OverridesController {
  const pageKey = page?.key ?? null;
  const origin = page?.origin ?? null;
  const [state, setState] = useState<{ pageKey: string | null; log: OverrideRecord[]; error: string | null }>(
    {
      pageKey: null,
      log: [],
      error: null,
    },
  );

  useEffect(() => {
    if (pageKey === null) return;
    let current = true;
    store.listOverrides(pageKey).then(
      (log) => {
        if (current) setState({ pageKey, log, error: null });
      },
      (error: unknown) => {
        if (current) setState({ pageKey, log: [], error: storageMessage(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [store, pageKey]);

  const fail = useCallback((error: unknown) => {
    setState((previous) => ({ ...previous, error: storageMessage(error) }));
  }, []);

  const add = useCallback(
    async (override: Override) => {
      if (pageKey === null || origin === null) return;
      try {
        const record = await store.addOverride({ pageKey, origin, override });
        setState((previous) =>
          previous.pageKey === pageKey ? { pageKey, log: [...previous.log, record], error: null } : previous,
        );
      } catch (error) {
        fail(error);
      }
    },
    [store, pageKey, origin, fail],
  );

  const remove = useCallback(
    async (id: string) => {
      try {
        await store.removeOverride(id);
        setState((previous) => ({
          ...previous,
          log: previous.log.filter((record) => record.id !== id),
          error: null,
        }));
      } catch (error) {
        fail(error);
      }
    },
    [store, fail],
  );

  const last = state.log.at(-1)?.id;
  const undo = useCallback(async () => {
    if (last !== undefined) await remove(last);
  }, [last, remove]);

  const loaded = pageKey !== null && state.pageKey === pageKey;
  const log = loaded ? state.log : NO_LOG;
  // One object per change, so what depends on it recomputes only then.
  return useMemo(
    () => ({ log, loaded, error: state.error, add, remove, undo }),
    [log, loaded, state.error, add, remove, undo],
  );
}

const NO_LOG: readonly OverrideRecord[] = [];
