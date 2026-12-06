import { compareStrings } from '../atoms/exact-atoms';
import { COLLISION_SIZE_RATIO } from '../config';
import { isPascalCase, toPascalCase } from './identifier';
import { meaningfulWords } from './words';
import { CONTEXT_PREFIXES, NON_NAME_WORDS, VOCABULARY } from './vocabulary';

/** What collision resolution needs of one top-level component. */
export interface NameClaim {
  readonly id: string;
  readonly instanceCount: number;
  /** The first instance's node id: among equally frequent components, the earlier on the page wins. */
  readonly firstNode: number;
  /** The rule's name before resolution. */
  readonly name: string;
  /**
   * Position of the rule that gave the name in the rule list; lower is more
   * trusted. Absent means first. The `role=banner` landmark (rule 3) is the
   * Header before any card's `<header>` (rule 7), however many cards there are.
   */
  readonly priority?: number;
  /** Role of the landmark around most instances, or null. */
  readonly context: string | null;
  readonly classTokens: readonly string[];
  /**
   * What the instances show, as name words (`Image`, `Icon`, `Link`): a
   * collision is told apart by one the winner lacks. Absent means none.
   */
  readonly traits?: readonly string[];
  /** The representative's area in px², to tell a Large card from a Small one. Absent means unknown. */
  readonly area?: number;
  /**
   * The label the instances agree on, as name words (`LearnMore`, `Related`),
   * and the phrase it came from: a collision is told apart by it before a
   * number. Absent or null means none.
   */
  readonly text?: { readonly words: string; readonly phrase: string } | null;
}

/**
 * How a name was settled: `sole` when no more trusted or frequent component
 * claimed it, `qualified` when evidence told the two apart (`FooterButton`),
 * `ordinal` when only a number did (`Card2`).
 */
export type NameDistinction = 'sole' | 'qualified' | 'ordinal';

export interface ResolvedName {
  readonly name: string;
  /** What set this name apart from a more trusted or frequent component with the same base name, or null. */
  readonly qualifier: string | null;
  readonly distinction: NameDistinction;
}

/**
 * Makes every top-level name unique on the page (plan §6.9): among components
 * sharing a base name, the one named by the most trusted rule keeps it, then
 * the most frequent, then the first on the page, and each other one is
 * qualified by the first evidence that tells it apart from that winner:
 *
 * 1. its landmark context, when the winner's differs: `Button` → `FooterButton`;
 * 2. a class token the winner lacks: `Card` → `CompactCard`;
 * 3. a trait the winner lacks: `Card` → `ImageCard`, `Button` → `LinkButton`;
 * 4. its size, when it is COLLISION_SIZE_RATIO times larger or smaller: `LargeCard`, `SmallCard`;
 * 5. the label its instances agree on, when the winner's differs: `Button` → `FilterButton`;
 * 6. an ordinal, when nothing else does: `Card2`, `Card3`, in processing order.
 *
 * A qualified name never takes one already in use, so the result is unique
 * whatever the base names were. Deterministic: claims are processed by rule
 * priority, instance count, document order, then id, never by input order.
 * Returns names in input order.
 */
export function resolveNameCollisions(claims: readonly NameClaim[]): ResolvedName[] {
  const order = claims
    .map((claim, index) => ({ claim, index }))
    .sort(
      (a, b) =>
        (a.claim.priority ?? 0) - (b.claim.priority ?? 0) ||
        b.claim.instanceCount - a.claim.instanceCount ||
        a.claim.firstNode - b.claim.firstNode ||
        compareStrings(a.claim.id, b.claim.id),
    );

  const winners = new Map<string, NameClaim>();
  for (const { claim } of order) if (!winners.has(claim.name)) winners.set(claim.name, claim);
  const used = new Set(winners.keys());

  const resolved: ResolvedName[] = claims.map(() => ({ name: '', qualifier: null, distinction: 'sole' }));
  for (const { claim, index } of order) {
    const winner = winners.get(claim.name);
    if (winner === claim) {
      resolved[index] = { name: claim.name, qualifier: null, distinction: 'sole' };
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
    options.push(qualified(`${prefix}${claim.name}`, `in ${claim.context ?? ''}`));
  }
  const theirs = new Set(winner?.classTokens ?? []);
  for (const token of claim.classTokens) {
    if (theirs.has(token)) continue;
    const words = meaningfulWords(token).filter((word) => !NON_NAME_WORDS.has(word));
    const qualifier = toPascalCase(words);
    if (!isPascalCase(qualifier)) continue;
    // A token that ends with the base name, or with a component word of its
    // own, is a whole name: `nav-button` for `Button`, `timeline-item` for `TableRow`.
    const whole = qualifier.endsWith(claim.name) || VOCABULARY.has(words.at(-1) ?? '');
    const name = whole ? qualifier : `${qualifier}${claim.name}`;
    options.push(qualified(name, `class "${token}"`));
  }
  const theirTraits = new Set(winner?.traits ?? []);
  for (const trait of claim.traits ?? []) {
    if (theirTraits.has(trait) || claim.name.includes(trait)) continue;
    options.push(qualified(`${trait}${claim.name}`, `shows ${trait.toLowerCase()}`));
  }
  const size = sizeWord(claim.area, winner?.area);
  if (size) options.push(qualified(`${size}${claim.name}`, size === 'Large' ? 'larger' : 'smaller'));
  const text = claim.text;
  if (text && text.words !== winner?.text?.words && !claim.name.startsWith(text.words)) {
    const name = text.words.endsWith(claim.name) ? text.words : `${text.words}${claim.name}`;
    options.push(qualified(name, `label "${text.phrase}"`));
  }
  return options;
}

const qualified = (name: string, qualifier: string): ResolvedName => ({
  name,
  qualifier,
  distinction: 'qualified',
});

/** `Large` or `Small` when the claim is COLLISION_SIZE_RATIO times the winner's area or less; else null. */
function sizeWord(area: number | undefined, theirs: number | undefined): 'Large' | 'Small' | null {
  if (area === undefined || theirs === undefined || area <= 0 || theirs <= 0) return null;
  if (area >= COLLISION_SIZE_RATIO * theirs) return 'Large';
  if (theirs >= COLLISION_SIZE_RATIO * area) return 'Small';
  return null;
}

function ordinal(name: string, used: ReadonlySet<string>): ResolvedName {
  for (let n = 2; ; n++) {
    if (!used.has(`${name}${n}`)) return { name: `${name}${n}`, qualifier: `#${n}`, distinction: 'ordinal' };
  }
}
