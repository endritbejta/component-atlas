/**
 * Words ↔ identifiers. Component names are PascalCase identifiers
 * (`ProductCard`) so they can name a code component as they stand; the words
 * come from class tokens, test ids and tags, written in any convention.
 */

/** A valid component name: an upper-case letter, then letters and digits. */
export const PASCAL_CASE = /^[A-Z][A-Za-z0-9]*$/;

/** Abbreviations developers write in class names and test ids, spelled out in names. */
const EXPANSIONS: Readonly<Record<string, string>> = {
  btn: 'button',
  img: 'image',
  pic: 'picture',
  txt: 'text',
  msg: 'message',
  desc: 'description',
  num: 'number',
  qty: 'quantity',
  thumb: 'thumbnail',
};

/**
 * `product-card`, `product_card`, `productCard`, `ProductCard 3` → `['product',
 * 'card']`. Digits-only words are dropped: they are list positions and ids
 * (`card-3`, `row_12`), never part of the name.
 */
export function splitWords(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0 && !/^\d+$/.test(word));
}

/**
 * Splits a run-together word at a known word it ends with, repeatedly:
 * `changelogitem` → `changelog item`, `sphinxsidebar` → `sphinx sidebar`.
 * Class tokens are lower-cased, so `changelogItem` arrives without its
 * capital; the vocabulary's head nouns are what can be recovered. The head
 * left over must itself be a known word or at least COMPOUND_MIN_HEAD
 * letters, so `navitem` splits but `sortable` does not become `sor table`.
 */
export function splitCompound(word: string, known: ReadonlySet<string>): string[] {
  if (known.has(word)) return [word];
  for (let cut = COMPOUND_MIN_TAIL; cut <= word.length - COMPOUND_MIN_TAIL; cut++) {
    const head = word.slice(0, cut);
    const tail = word.slice(cut);
    if (known.has(tail) && (known.has(head) || head.length >= COMPOUND_MIN_HEAD))
      return [...splitCompound(head, known), tail];
  }
  return [word];
}

/** The shortest vocabulary word a compound can end with (`tab`, `nav`), and the shortest unknown head. */
const COMPOUND_MIN_TAIL = 3;
const COMPOUND_MIN_HEAD = 4;

/** `['product', 'card']` → `ProductCard`; abbreviations expanded; empty for no words. */
export function toPascalCase(words: readonly string[]): string {
  // An identifier cannot start with a digit: `2col card` names a ColCard.
  const joined = words
    .map((word) => EXPANSIONS[word] ?? word)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')
    .replace(/^[0-9]+/, '');
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

export const isPascalCase = (name: string): boolean => PASCAL_CASE.test(name);
