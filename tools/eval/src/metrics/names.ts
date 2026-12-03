import type { ClusterMatch } from './matching';

/** The names a matched true component accepts. */
export interface AcceptedNames {
  readonly name: string;
  readonly synonyms: readonly string[];
}

/**
 * Share of matched components whose predicted name is the expected name or a
 * synonym. Null ("n/a") when nothing is named: the exact-atom engine names
 * nothing, and 0% would read as a failure rather than "not measured yet".
 * Unnamed predictions among named ones count as wrong.
 */
export function acceptedNameRate(
  matches: readonly ClusterMatch[],
  accepted: ReadonlyMap<string, AcceptedNames>,
  predictedNames: ReadonlyMap<string, string>,
): number | null {
  const hits = acceptedNameCount(matches, accepted, predictedNames);
  return hits === null ? null : hits / matches.length;
}

/** How many matched components are named acceptably; null when the rate is (see `acceptedNameRate`). */
export function acceptedNameCount(
  matches: readonly ClusterMatch[],
  accepted: ReadonlyMap<string, AcceptedNames>,
  predictedNames: ReadonlyMap<string, string>,
): number | null {
  if (predictedNames.size === 0 || matches.length === 0) return null;
  let hits = 0;
  for (const match of matches) {
    if (isAcceptedName(predictedNames.get(match.predicted), accepted.get(match.truth))) hits += 1;
  }
  return hits;
}

/** Whether one matched component's predicted name is accepted. */
export function isAcceptedName(name: string | undefined, want: AcceptedNames | undefined): boolean {
  if (name === undefined || !want) return false;
  const key = nameKey(name);
  return [want.name, ...want.synonyms].some((candidate) => nameKey(candidate) === key);
}

/**
 * Names compare by letters and digits only, case-insensitively: `ProductCard`,
 * `product card` and `product-card` agree. A qualifier such as
 * `Button (footer)` (plan §6.9) is part of the name and must be accepted
 * explicitly.
 */
export const nameKey = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
