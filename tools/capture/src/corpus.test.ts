import { describe, expect, it } from 'vitest';
import { Corpus } from './corpus';

const FILE = `# slug  category  stack  captured  url  [deep]
shop-demo  ecommerce  nextjs,tailwind  -  https://shop.example.com/  deep

hn  news  plain-html  2026-11-01  https://news.ycombinator.com/`;

describe('Corpus', () => {
  it('parses entries and ignores comments and blank lines', () => {
    expect(Corpus.parse(FILE).entries).toEqual([
      {
        slug: 'shop-demo',
        category: 'ecommerce',
        stack: 'nextjs,tailwind',
        captured: null,
        url: 'https://shop.example.com/',
        deep: true,
      },
      {
        slug: 'hn',
        category: 'news',
        stack: 'plain-html',
        captured: '2026-11-01',
        url: 'https://news.ycombinator.com/',
        deep: false,
      },
    ]);
  });

  it('records capture dates and writes the file back with comments kept and columns aligned', () => {
    const updated = Corpus.parse(FILE).withCaptured(new Set(['shop-demo']), '2026-11-28');
    expect(updated.format()).toBe(`# slug  category  stack  captured  url  [deep]
shop-demo  ecommerce  nextjs,tailwind  2026-11-28  https://shop.example.com/  deep

hn         news       plain-html       2026-11-01  https://news.ycombinator.com/`);
  });

  it('round-trips its own output', () => {
    const corpus = Corpus.parse(FILE);
    expect(Corpus.parse(corpus.format()).entries).toEqual(corpus.entries);
  });

  it.each([
    ['a missing column', 'hn news plain-html https://x.test/', 2, /expected slug/],
    ['an unknown category', 'hn blog plain-html - https://x.test/', 2, /category "blog"/],
    ['a slug that is not kebab-case', 'Hacker_News news html - https://x.test/', 2, /kebab-case/],
    ['a malformed date', 'hn news html 28/11/2026 https://x.test/', 2, /YYYY-MM-DD/],
    ['an unknown flag', 'hn news html - https://x.test/ fast', 2, /unexpected "fast"/],
    [
      'a duplicate slug',
      'hn news html - https://x.test/\nhn news html - https://y.test/',
      3,
      /duplicate slug/,
    ],
  ])('rejects %s, naming the line', (_, text, line, message) => {
    const parse = () => Corpus.parse(`# header\n${text}`);
    expect(parse).toThrow(message);
    expect(parse).toThrow(`corpus line ${line}:`);
  });
});
