import { compareStrings } from '../atoms/exact-atoms';
import { isPascalCase, toPascalCase } from './identifier';
import { meaningfulWords } from './words';
import { CONTEXT_PREFIXES, NON_NAME_WORDS } from './vocabulary';

/** What collision resolution needs of one top-level component. */
export interface NameClaim {
  readonly id: string;
  readonly instanceCount: number;
  /** The first instance's node id: among equally frequent components, the earlier on the page wins. */
  readonly firstNode: number;
  /** The rule's name before resolution. */
  readonly name: string;
  /** Role of the landmark around most instances, or null. */
  readonly context: string | null;
  readonly classTokens: readonly string[];
}

export interface ResolvedName {
  readonly name: string;
  /** What set this name apart from a more frequent component with the same base name, or null. */
  readonly qualifier: string | null;
}

/**
 * Makes every top-level name unique on the page (plan §6.9): among components
 * sharing a base name, the most frequent (then the first on the page) keeps it, and
 * each other one is qualified by the first evidence that tells it apart:
 *
 * 1. its landmark context, when the winner's differs: `Button` → `FooterButton`;
 * 2. a class token the winner lacks: `Card` → `CompactCard`;
 * 3. an ordinal: `Card2`, `Card3`, in frequency order.
 *
 * A qualified name never takes one already in use, so the result is unique
 * whatever the base names were. Deterministic: claims are processed by
 * instance count, then document order (the page header before a card's
 * header), then id, never by input order. Returns names in input order.
 */
export function resolveNameCollisions(claims: readonly NameClaim[]): ResolvedName[] {
  const order = claims
    .map((claim, index) => ({ claim, index }))
    .sort(
      (a, b) =>
        b.claim.instanceCount - a.claim.instanceCount ||
        a.claim.firstNode - b.claim.firstNode ||
        compareStrings(a.claim.id, b.claim.id),
    );

  const winners = new Map<string, NameClaim>();
  for (const { claim } of order) if (!winners.has(claim.name)) winners.set(claim.name, claim);
  const used = new Set(winners.keys());

  const resolved: ResolvedName[] = claims.map(() => ({ name: '', qualifier: null }));
  for (const { claim, index } of order) {
    const winner = winners.get(claim.name);
    if (winner === claim) {
      resolved[index] = { name: claim.name, qualifier: null };
      continue;
    }
    const pick =
      qualifiedNames(claim, winner).find((option) => !used.has(option.name)) ?? ordinal(claim.name, used);
    used.add(pick.name);
    resolved[index] = pick;
  }
  return resolved;
}

function qualifiedNames(claim: NameClaim, winner: NameClaim | undefined): ResolvedName[] {
  const options: ResolvedName[] = [];
  const prefix = claim.context === null ? undefined : CONTEXT_PREFIXES[claim.context];
  if (prefix && claim.context !== winner?.context && !claim.name.startsWith(prefix)) {
    options.push({ name: `${prefix}${claim.name}`, qualifier: `in ${claim.context ?? ''}` });
  }
  const theirs = new Set(winner?.classTokens ?? []);
  for (const token of claim.classTokens) {
    if (theirs.has(token)) continue;
    const qualifier = toPascalCase(meaningfulWords(token).filter((word) => !NON_NAME_WORDS.has(word)));
    if (!isPascalCase(qualifier)) continue;
    // A token that already ends with the base name is the whole name: `nav-button` for `Button`.
    const name = qualifier.endsWith(claim.name) ? qualifier : `${qualifier}${claim.name}`;
    options.push({ name, qualifier: `class "${token}"` });
  }
  return options;
}

function ordinal(name: string, used: ReadonlySet<string>): ResolvedName {
  for (let n = 2; ; n++) {
    if (!used.has(`${name}${n}`)) return { name: `${name}${n}`, qualifier: `#${n}` };
  }
}
