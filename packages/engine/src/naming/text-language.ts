import type { ComponentCategory } from '@component-atlas/schema';

/**
 * Turning a phrase the page shows ("Add to bag", "On this page") into name
 * words, per language. Only English is read today. A phrase no language
 * accepts names nothing, and the component keeps its structural name: a
 * German "In den Warenkorb" button stays a Button rather than becoming a
 * mangled English one.
 *
 * The extension point: another language is one more `TextLanguage` in
 * TEXT_LANGUAGES, with its own stop words and synonyms. Rules never change.
 */

/** Words a phrase becomes, and whether they are a whole name already. */
export interface PhraseWords {
  readonly words: readonly string[];
  /**
   * The words name the component on their own (`table of contents`), so no
   * head noun is added; otherwise the rule appends one (`add to cart` + Button).
   */
  readonly whole: boolean;
  /** For a whole name, its category: a table of contents is navigation, though `table` is content. */
  readonly category?: ComponentCategory;
}

export interface TextLanguage {
  /** BCP 47 code, for the evidence line. */
  readonly code: string;
  /** Whether this language can read the phrase at all (its script). */
  readonly reads: (phrase: string) => boolean;
  /** Words dropped from a phrase that no synonym matched: articles, possessives, prepositions. */
  readonly stopWords: ReadonlySet<string>;
  /**
   * Words that rank a region or say it is one, without saying what it holds:
   * "main", "primary navigation". A phrase of these alone names nothing; the
   * region is named by its role and where it sits instead.
   */
  readonly rankWords: ReadonlySet<string>;
  /**
   * Phrases that mean one thing, matched against the whole normalised phrase
   * and replaced by canonical words, which are kept as they are (stop words included).
   */
  readonly synonyms: readonly Synonym[];
}

export interface Synonym {
  readonly pattern: RegExp;
  readonly words: readonly string[];
  /** Set for a whole name (see `PhraseWords.whole`), with its category. */
  readonly whole?: ComponentCategory;
}

const synonym = (pattern: RegExp, words: string, whole?: ComponentCategory): Synonym =>
  whole ? { pattern, words: words.split(' '), whole } : { pattern, words: words.split(' ') };

/**
 * English. Synonyms cover the calls to action and controls sites word in
 * many ways, so the same control gets the same name on every site.
 */
export const ENGLISH: TextLanguage = {
  code: 'en',
  // Letters, digits, spaces and the punctuation of short UI labels; any other script is not English.
  reads: (phrase) => /^[a-z0-9 '’&+\-–—.,:!?/()|…→←›‹»«]*$/i.test(phrase),
  stopWords: new Set(
    'a an the this that these those your our my their its his her of for and or to with on in at by from as'.split(
      ' ',
    ),
  ),
  rankWords: new Set('main primary secondary global site navigation nav menu'.split(' ')),
  synonyms: [
    // A product's call to action, however the shop words it.
    synonym(
      /^(?:add to (?:cart|bag|basket|trolley)|add to shopping (?:cart|bag)|buy(?: it)? now|buy)$/,
      'add to cart',
    ),
    synonym(
      // Not a bare "Save": that saves a form.
      /^(?:add to (?:wish ?list|favou?rites)|save (?:for later|to wish ?list)|wish ?list|favou?rite)$/,
      'wishlist',
    ),
    // Carousel and pager arrows: "Next slide", "Go to next", "Navigate next".
    synonym(/^(?:go to |navigate |show |view )?(?:the )?next(?: (?:slide|page|item|image|one))?$/, 'next'),
    synonym(
      /^(?:go to |navigate |show |view )?(?:the )?(?:previous|prev)(?: (?:slide|page|item|image|one))?$/,
      'previous',
    ),
    synonym(/^(?:close|dismiss)(?: .*)?$/, 'close'),
    // A menu toggle; a nav labelled "Main navigation" is not one, so a bare "navigation" needs the verb.
    synonym(
      /^(?:(?:open|toggle|show) (?:the )?(?:main |site )?(?:menu|navigation|nav)|(?:main |site )?menu)$/,
      'menu',
    ),
    synonym(/^(?:open )?search(?: .*)?$/, 'search'),
    // A site-wide notice above the header, however the region is labelled.
    synonym(/^(?:site )?announcements?(?: bar| banner)?$/, 'announcement bar', 'layout'),
    // The in-page table of contents of docs and articles.
    synonym(
      /^(?:on this page|in this (?:article|page|section)|contents|table of contents)$/,
      'table of contents',
      'navigation',
    ),
  ],
};

/** In the order they are tried; the first that reads a phrase reads it. */
export const TEXT_LANGUAGES: readonly TextLanguage[] = [ENGLISH];

/**
 * A label as it is compared between instances: lower case, single spaces,
 * no edge punctuation. Two instances agree when these are equal.
 */
export function normalisePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .trim();
}

/**
 * The words a normalised phrase names a component with, or null when no
 * language reads it, or it says nothing once stop words and numbers go, or
 * only ranks a region ("main navigation"), or it is longer than `maxWords`
 * (a sentence is content, not a label).
 */
export function phraseWords(
  phrase: string,
  maxWords: number,
  languages: readonly TextLanguage[] = TEXT_LANGUAGES,
): (PhraseWords & { readonly language: string }) | null {
  const language = languages.find((candidate) => candidate.reads(phrase));
  if (!language) return null;
  const match = language.synonyms.find(({ pattern }) => pattern.test(phrase));
  if (match) {
    const { words, whole } = match;
    return whole
      ? { words, whole: true, category: whole, language: language.code }
      : { words, whole: false, language: language.code };
  }
  // A count at either edge ("Cart (3)", "12 comments") is dropped; a number inside a phrase
  // ("Last 7 days") means the label shows a value, the current selection, and names nothing.
  const uncounted = phrase.replace(/^\d+\s+|\s*\(?\d+\)?$/g, '');
  if (/\d/.test(uncounted)) return null;
  const words = uncounted
    .split(/[^\p{L}]+/u)
    .filter((word) => word.length > 1 && !language.stopWords.has(word));
  if (words.length === 0 || words.length > maxWords) return null;
  if (words.every((word) => language.rankWords.has(word))) return null;
  return { words, whole: false, language: language.code };
}
