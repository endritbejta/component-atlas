import type { Override, UnmatchedReason } from '@component-atlas/schema';

/** One override in words: `rename Card → Tile`, `merge Chip into Card`. */
export function describeOverride(override: Override): string {
  switch (override.kind) {
    case 'rename':
      return `rename ${override.target.name} → ${override.name}`;
    case 'hide':
      return `hide ${override.target.name}`;
    case 'merge':
      return `merge ${override.source.name} into ${override.target.name}`;
    case 'split': {
      const atoms = override.atoms.length === 1 ? '1 atom' : `${override.atoms.length} atoms`;
      return `split ${atoms} off ${override.target.name} as ${override.name}`;
    }
  }
}

export const UNMATCHED_COPY: Readonly<Record<UnmatchedReason, string>> = {
  target_missing: 'the component is not on the page any more',
  source_missing: 'the component to merge in is not on the page any more',
  atoms_missing: 'the atoms to split off are not in the component any more',
  split_invalid: 'it would split off the component’s medoid or every atom',
  name_taken: 'another component has that name now',
};
