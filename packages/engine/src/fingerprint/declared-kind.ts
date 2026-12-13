import type { ComponentCategory, NodeRecord } from '@component-atlas/schema';
import { splitCompound, splitWords } from '../naming/identifier';
import { VOCABULARY } from '../naming/vocabulary';
import { classifyClass } from '../normalise/classes/normalise-classes';

/**
 * The small units a design system names after what they are, whatever they
 * look like: a category tag drawn as plain text, a checkbox whose box is a
 * pseudo-element. Component libraries put the unit's name on its root
 * element (`MetaDataTag`, `chip`, `btn`), so the author's own word is the
 * evidence the box and the role lack.
 */
export type DeclaredKind = 'control' | 'indicator';

/** What a head word declares: the kind of unit, and the noun and category naming gives it. */
export interface Declaration {
  readonly kind: DeclaredKind;
  /** PascalCase: `btn` declares a Button. */
  readonly noun: string;
  readonly category: ComponentCategory;
}

const declares = (kind: DeclaredKind, noun: string, category: ComponentCategory): Declaration => ({
  kind,
  noun,
  category,
});

/** Head words that declare a control or an indicator. Plurals (`tags`) name a list of them, not one. */
const DECLARATIONS: ReadonlyMap<string, Declaration> = new Map([
  ['button', declares('control', 'Button', 'control')],
  ['btn', declares('control', 'Button', 'control')],
  ['toggle', declares('control', 'Toggle', 'control')],
  ['switch', declares('control', 'Switch', 'control')],
  ['checkbox', declares('control', 'Checkbox', 'form')],
  ['radio', declares('control', 'Radio', 'form')],
  ['badge', declares('indicator', 'Badge', 'indicator')],
  ['tag', declares('indicator', 'Tag', 'indicator')],
  ['chip', declares('indicator', 'Chip', 'indicator')],
  ['pill', declares('indicator', 'Pill', 'indicator')],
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

/** What the node's own class tokens or test id declare it to be, or null; the first that declares wins. */
export function declaration(node: NodeRecord): Declaration | null {
  const names = node.classes.flatMap(spelledToken);
  const testId = node.attrs['data-testid'];
  for (const name of testId === undefined ? names : [...names, testId]) {
    const head = headWord(name);
    const declared = head === null ? undefined : DECLARATIONS.get(head);
    if (declared) return declared;
  }
  return null;
}

/**
 * A class's token (`normalise-classes.ts`), in the author's spelling where
 * normalising only lowercased it: the humps of a fused prefix are word
 * breaks (`MuiCheckbox-root`: mui, checkbox), which the lowercase token
 * loses. A token normalising rewrote (a CSS module's, hash dropped) is used
 * as it is.
 */
function spelledToken(className: string): string[] {
  const { token } = classifyClass(className).facet;
  if (token === undefined) return [];
  return [token === className.toLowerCase() ? className : token];
}

/** The kind the node's own class tokens or test id declare, or null. */
export const declaredKind = (node: NodeRecord): DeclaredKind | null => declaration(node)?.kind ?? null;
