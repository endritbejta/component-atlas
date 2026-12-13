import type { NameVerdict, NameVerdictKind } from '@component-atlas/schema';
import type { Reviewer } from './labels-reducer';
import type { HighNameCandidate } from './protocol';

export interface VerdictInput {
  readonly candidate: HighNameCandidate;
  readonly engineVersion: string;
  readonly kind: NameVerdictKind;
  /** The right name, for `renamed` only. */
  readonly rightName: string | null;
  readonly reviewer: Reviewer;
  /** The verdict this one replaces, if any. */
  readonly previous: NameVerdict | undefined;
  /** Why; omitted when the reviewer gave no reason. */
  readonly note?: string | undefined;
}

/**
 * A verdict on one High component, keyed to what the reviewer saw (engine
 * version, id, name, instances) so it goes stale when the engine moves on.
 * Shared by the app's name step and the review pass script, so both sign
 * verdicts the same way.
 */
export function verdictFor(input: VerdictInput): NameVerdict {
  const { candidate, kind, reviewer, previous } = input;
  const note = input.note?.trim();
  return {
    component: {
      id: candidate.id,
      engineVersion: input.engineVersion,
      name: candidate.name,
      instances: [...candidate.instances],
    },
    verdict: kind,
    name: kind === 'renamed' ? input.rightName : null,
    // A component the reviewer already added stays added, unless they now say it is none.
    addedAs: kind === 'not-component' ? null : (previous?.addedAs ?? null),
    reviewedBy: reviewer.name,
    reviewerKind: reviewer.kind,
    ...(note ? { note } : {}),
  };
}
