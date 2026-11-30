import {
  overridesOn,
  proposeHide,
  proposeMerge,
  proposeRename,
  proposeSplit,
  type Inventory,
  type Proposal,
} from '@component-atlas/inventory';
import { useMemo } from 'react';
import type { OverridesController } from '../history/use-overrides';

/** What the detail view can change. Each resolves to null when done, or to why it was refused. */
export interface ComponentEdits {
  readonly rename: (componentId: string, text: string) => Promise<string | null>;
  readonly hide: (componentId: string) => Promise<string | null>;
  /** Removes the hide overrides that act on the component. */
  readonly unhide: (componentId: string) => Promise<string | null>;
  /** `sourceId` joins `targetId`. */
  readonly merge: (targetId: string, sourceId: string) => Promise<string | null>;
  readonly split: (componentId: string, atomIds: readonly string[]) => Promise<string | null>;
}

/** Proposals checked against what the user sees, appended to the page's log when accepted. */
export function useComponentEdits(inventory: Inventory, overrides: OverridesController): ComponentEdits {
  return useMemo(() => {
    const commit = async (proposal: Proposal): Promise<string | null> => {
      if (!proposal.ok) return proposal.message;
      await overrides.add(proposal.override);
      return null;
    };
    return {
      rename: (id, text) => commit(proposeRename(inventory, id, text)),
      hide: (id) => commit(proposeHide(inventory, id)),
      unhide: async (id) => {
        const hides = overridesOn(inventory, id).filter(({ override }) => override.kind === 'hide');
        for (const { id: overrideId } of hides) await overrides.remove(overrideId);
        return null;
      },
      merge: (targetId, sourceId) => commit(proposeMerge(inventory, targetId, sourceId)),
      split: (id, atomIds) => commit(proposeSplit(inventory, id, atomIds)),
    };
  }, [inventory, overrides]);
}
