import { createIndexedDbStore, type AtlasStore } from '@component-atlas/storage';
import { createContext, useContext, type ReactNode } from 'react';
import { HISTORY_DATABASE_NAME, HISTORY_RETENTION } from '../../config';

/** The panel's local history: IndexedDB on the extension's origin. */
export const openAtlasStore = (): AtlasStore =>
  createIndexedDbStore({ factory: indexedDB, name: HISTORY_DATABASE_NAME, retention: HISTORY_RETENTION });

const AtlasStoreContext = createContext<AtlasStore | null>(null);

export function AtlasStoreProvider({ store, children }: { store: AtlasStore; children: ReactNode }) {
  return <AtlasStoreContext value={store}>{children}</AtlasStoreContext>;
}

export function useAtlasStore(): AtlasStore {
  const store = useContext(AtlasStoreContext);
  if (!store) throw new Error('useAtlasStore needs an AtlasStoreProvider above it');
  return store;
}
