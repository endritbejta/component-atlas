import type { NodeRecord } from '@component-atlas/schema';
import { splitCompound, splitWords } from '../naming/identifier';
import { VOCABULARY } from '../naming/vocabulary';
import { normaliseClasses } from '../normalise/classes/normalise-classes';

/**
 * The small units a design system names after what they are, whatever they
 * look like: a category tag drawn as plain text, a checkbox whose box is a
 * pseudo-element. Component libraries put the unit's name on its root
 * element (`MetaDataTag`, `chip`, `btn`), so the author's own word is the
 * evidence the box and the role lack.
 */
export type DeclaredKind = 'control' | 'indicator';

/** Head words that declare a control or an indicator. Plurals (`tags`) name a list of them, not one. */
const DECLARED_KINDS: ReadonlyMap<string, DeclaredKind> = new Map([
  ...['button', 'btn', 'toggle', 'switch', 'checkbox', 'radio'].map((w) => [w, 'control'] as const),
  ...['badge', 'tag', 'chip', 'pill'].map((w) => [w, 'indicator'] as const),
]);

/**
 * Suffixes that name the element itself rather than a part of it
 * (`TagStyled`, `chip-root`), skipped to find the head word. `wrapper`,
 * `container` and `group` are not among them: a `button-wrapper` holds a
 * button and is not one.
 */
const SELF_SUFFIXES: ReadonlySet<string> = new Set(['root', 'styled', 'el', 'component']);

const KNOWN_WORDS: ReadonlySet<string> = new Set(VOCABULARY.keys());

/** The last word of a class token or test id, past self suffixes: `meta-data-tag-styled` → `tag`. */
export function headWord(text: string): string | null {
  const words = splitWords(text).flatMap((word) => splitCompound(word, KNOWN_WORDS));
  for (let i = words.length - 1; i >= 0; i--) {
    const word = words[i] ?? '';
    if (!SELF_SUFFIXES.has(word)) return word;
  }
  return null;
}

/** The kind the node's own class tokens or test id declare, or null. */
export function declaredKind(node: NodeRecord): DeclaredKind | null {
  const names = normaliseClasses(node.classes, []).tokens;
  const testId = node.attrs['data-testid'];
  for (const name of testId === undefined ? names : [...names, testId]) {
    const head = headWord(name);
    const kind = head === null ? undefined : DECLARED_KINDS.get(head);
    if (kind) return kind;
  }
  return null;
}
