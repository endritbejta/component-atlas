import { HASH_ALLOWLIST, HASH_MIN_LENGTH } from '../../config';

/**
 * Is this class (or class segment) a build-generated hash rather than a word?
 * `kBzEaZ`, `x7Gh2`, `e3b0c442` are; `product-tile`, `heading2`, `2xl`,
 * `ProductCard`, `CTA` are not. Plan §6.2: five or more characters that mix
 * digits and letters, or mix case unlike real words, and are not allowlisted.
 *
 * The class is split on `-` and `_`, and any one hash-like segment marks the
 * whole class: `css-1x2y3z-Button` and `jsx-2918372` are generated even though
 * parts of them are words. Tuned against every class name in fixtures/pages.
 */
export function isGeneratedHash(className: string): boolean {
  return className.split(/[-_]+/).some(isHashSegment);
}

function isHashSegment(segment: string): boolean {
  if (segment.length < HASH_MIN_LENGTH || HASH_ALLOWLIST.has(segment.toLowerCase())) return false;
  return (
    interleavesDigits(segment) ||
    leadsWithDigits(segment) ||
    hasUnwordlyCase(segment) ||
    lacksVowels(segment) ||
    hasVowellessPiece(segment) ||
    isLongNumber(segment)
  );
}

/**
 * Letters and digits alternating more than once (`x7Gh2`, `a1b2c3`), not a
 * word with a number on one end (`heading2`, `col12`, `2xl`, `h264`).
 */
const interleavesDigits = (segment: string): boolean => /[a-z]\d+[a-z]|\d[a-z]+\d/i.test(segment);

/** Digits, then three or more letters (`31pjnn`, `18202ia`); `2xl`, `100vh`, `1080px` have fewer. */
const leadsWithDigits = (segment: string): boolean => /^\d+[a-z]{3,}$/i.test(segment);

/**
 * Real identifiers are lower case, upper case, or Pascal/camel case whose
 * runs of lower case are at least two letters (`productCard`, `NavBar`,
 * `HTMLParser`, `parseURL`). Generated ones flip case every letter or two
 * (`kBzEaZ`, `eUixcX`) or end in a lone capital (`ewmvhB`).
 */
const WORDLY_CASE = /^(?:[a-z]+|[A-Z]+|[A-Z]*[a-z]{2,}(?:[A-Z]+[a-z]{2,})*(?:[A-Z]{2,})?)$/;
const hasUnwordlyCase = (segment: string): boolean => /^[a-z]+$/i.test(segment) && !WORDLY_CASE.test(segment);

/** Five or more letters without a vowel (y counts) are not a word in the languages we see: `bxkqz`. */
const lacksVowels = (segment: string): boolean => /^[a-z]+$/i.test(segment) && !/[aeiouy]/i.test(segment);

/**
 * A camel-case piece of three or more letters without a vowel (`brq` in
 * `brqMig`, `Dfsg` in `enDfsg`): styled-components' class hashes. Common
 * abbreviations (`btnLarge`, `srcSet`) are allowlisted.
 */
const hasVowellessPiece = (segment: string): boolean =>
  /^[a-z]+$/i.test(segment) &&
  segment
    .split(/(?=[A-Z])/)
    .some(
      (piece) => piece.length >= 3 && !/[aeiouy]/i.test(piece) && !HASH_ALLOWLIST.has(piece.toLowerCase()),
    );

/** `jsx-2918372`: build tools number their scopes. */
const isLongNumber = (segment: string): boolean => /^\d+$/.test(segment);
