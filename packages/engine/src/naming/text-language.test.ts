import { describe, expect, it } from 'vitest';
import { TEXT_NAME_MAX_WORDS } from '../config';
import { ENGLISH, normalisePhrase, phraseWords, type TextLanguage } from './text-language';

const words = (phrase: string) => phraseWords(normalisePhrase(phrase), TEXT_NAME_MAX_WORDS);

describe('normalisePhrase', () => {
  it('compares labels without case, spacing or edge punctuation', () => {
    expect(normalisePhrase('  Learn   more → ')).toBe('learn more');
    expect(normalisePhrase('Add to bag!')).toBe('add to bag');
    expect(normalisePhrase('+')).toBe('');
  });
});

describe('phraseWords (English)', () => {
  it('keeps a verb–object phrase: the button says what it does', () => {
    expect(words('Learn more')).toEqual({ words: ['learn', 'more'], whole: false, language: 'en' });
    expect(words('Copy link')?.words).toEqual(['copy', 'link']);
  });

  // Synonyms: the same control gets the same name on every site, whatever its wording.
  it.each([
    ['Add to bag', ['add', 'to', 'cart']],
    ['Add to basket', ['add', 'to', 'cart']],
    ['Buy now', ['add', 'to', 'cart']],
    ['Add to wishlist', ['wishlist']],
    ['Save for later', ['wishlist']],
    ['Save', ['save']],
    ['Navigate next', ['next']],
    ['Previous slide', ['previous']],
    ['Dismiss announcement', ['close']],
    ['Open main menu', ['menu']],
    ['Search the docs', ['search']],
    ['Announcement', ['announcement', 'bar']],
  ])('reads "%s" as %j', (phrase, expected) => {
    expect(words(phrase)?.words).toEqual(expected);
  });

  it('marks a phrase that is a whole name, so no head noun is added', () => {
    expect(words('On this page')).toEqual({
      words: ['table', 'of', 'contents'],
      whole: true,
      category: 'navigation',
      language: 'en',
    });
    // A landmark's own label is not a menu toggle, and only ranks the landmark: it names nothing.
    expect(words('Main navigation')).toBeNull();
  });

  it('drops stop words and numbers: counts and positions are never part of a name', () => {
    expect(words('Comments (3)')?.words).toEqual(['comments']);
    expect(words('12 comments')?.words).toEqual(['comments']);
    expect(words('Open the notifications')?.words).toEqual(['open', 'notifications']);
    expect(words('12')).toBeNull();
  });

  it('names nothing by a label with a number inside: it shows a value, the current selection', () => {
    expect(words('Last 7 days')).toBeNull();
    expect(words('View all 24 stories')).toBeNull();
  });

  it('refuses a sentence: more than TEXT_NAME_MAX_WORDS words is content, not a label', () => {
    expect(words('Sonos adds iPhone home screen widgets')).toBeNull();
  });

  it('names nothing with a label that only ranks a region: the role and placement name it', () => {
    expect(words('Main')).toBeNull();
    expect(words('Primary navigation')).toBeNull();
    expect(words('Main menu')?.words).toEqual(['menu']);
    expect(words('Product navigation')?.words).toEqual(['product', 'navigation']);
  });

  it('names nothing in a script no language reads, so the structural name stays', () => {
    expect(words('カートに入れる')).toBeNull();
    expect(words('Ajouter à la liste')).toBeNull();
  });

  it('takes the first language that reads the phrase: the extension point', () => {
    const german: TextLanguage = {
      code: 'de',
      reads: (phrase) => /warenkorb|[äöüß]/.test(phrase),
      stopWords: new Set(['für', 'den']),
      rankWords: new Set(['haupt']),
      synonyms: [{ pattern: /^in den warenkorb$/, words: ['add', 'to', 'cart'] }],
    };
    expect(phraseWords('in den warenkorb', 3, [german, ENGLISH])).toEqual({
      words: ['add', 'to', 'cart'],
      whole: false,
      language: 'de',
    });
    expect(phraseWords('für später merken', 3, [german, ENGLISH])?.words).toEqual(['später', 'merken']);
    expect(phraseWords('learn more', 3, [german, ENGLISH])?.language).toBe('en');
  });
});
