import type { Atom, Component, Override, UnmatchedReason } from '@component-atlas/schema';

/** What the user changed on one component; all empty for the engine's component as it stands. */
export interface ComponentMarks {
  /** The name before the user renamed it, or null. */
  readonly renamedFrom: string | null;
  /** Names of the components merged into this one, in the order they were merged. */
  readonly mergedFrom: readonly string[];
  /** Name of the component this one was split off, or null. */
  readonly splitFrom: string | null;
  /** Names of the components split off this one. */
  readonly splitInto: readonly string[];
  /** "Not a component": out of the list and of exports unless shown on purpose. */
  readonly hidden: boolean;
}

export const NO_MARKS: ComponentMarks = {
  renamedFrom: null,
  mergedFrom: [],
  splitFrom: null,
  splitInto: [],
  hidden: false,
};

export const isEdited = (marks: ComponentMarks): boolean =>
  marks.renamedFrom !== null ||
  marks.mergedFrom.length > 0 ||
  marks.splitFrom !== null ||
  marks.splitInto.length > 0 ||
  marks.hidden;

export interface InventoryEntry {
  /** The component with every attached override applied. */
  readonly component: Component;
  readonly marks: ComponentMarks;
}

/**
 * How an override found its component: by id (the page is unchanged), by
 * member atoms, or by structural fingerprint. A merge reports its weaker ref.
 */
export const MATCH_TIERS = ['id', 'atoms', 'fingerprint'] as const;
export type MatchTier = (typeof MATCH_TIERS)[number];

/** An override as the log holds it. */
export interface LoggedOverride {
  readonly id: string;
  readonly override: Override;
}

/** What became of one override of the log: every override ends up as exactly one of these. */
export type OverrideOutcome =
  | {
      readonly id: string;
      readonly override: Override;
      readonly status: 'attached';
      /** The component it applies to now: for a split, the new one. */
      readonly component: string;
      readonly via: MatchTier;
    }
  | {
      readonly id: string;
      readonly override: Override;
      readonly status: 'unmatched';
      readonly reason: UnmatchedReason;
    };

/** An analysis with the user's override log applied: what the panel lists and what exports contain. */
export interface Inventory {
  readonly engineVersion: string;
  /** Visible and hidden components, by instance count (descending), then id. */
  readonly entries: readonly InventoryEntry[];
  /** The analysis's atoms, each pointing at the component it belongs to after merges and splits. */
  readonly atoms: readonly Atom[];
  /** One per logged override, in log order. */
  readonly outcomes: readonly OverrideOutcome[];
}
