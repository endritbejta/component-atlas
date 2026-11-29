import { splitCompound, splitWords } from './identifier';
import { DROPPED_NAME_WORDS, NON_NAME_WORDS, VOCABULARY } from './vocabulary';

const KNOWN_WORDS: ReadonlySet<string> = new Set(VOCABULARY.keys());

/**
 * The words of a token or id to build a name from: compounds split, styling
 * scaffolding dropped. Empty when nothing but scaffolding is there (`root`,
 * `inner-wrapper`): such a token names nothing.
 */
export function meaningfulWords(text: string): string[] {
  const words = splitWords(text).flatMap((word) => splitCompound(word, KNOWN_WORDS));
  if (words.every((word) => NON_NAME_WORDS.has(word) || DROPPED_NAME_WORDS.has(word) || word.length < 2))
    return [];
  const kept = words.filter((word) => !DROPPED_NAME_WORDS.has(word));
  return kept.length > 0 ? kept : words;
}
