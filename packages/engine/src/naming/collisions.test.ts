import { describe, expect, it } from 'vitest';
import { resolveNameCollisions, type NameClaim } from './collisions';
import { isPascalCase, splitCompound, splitWords, toPascalCase } from './identifier';

const claim = (id: string, name: string, overrides: Partial<NameClaim> = {}): NameClaim => ({
  id,
  instanceCount: 1,
  firstNode: 0,
  name,
  context: null,
  classTokens: [],
  ...overrides,
});

const names = (claims: readonly NameClaim[]) => resolveNameCollisions(claims).map((r) => r.name);

describe('resolveNameCollisions', () => {
  it('leaves distinct names alone', () => {
    expect(resolveNameCollisions([claim('a', 'Button'), claim('b', 'Card')])).toEqual([
      { name: 'Button', qualifier: null, distinction: 'sole' },
      { name: 'Card', qualifier: null, distinction: 'sole' },
    ]);
  });

  it('lets the most frequent keep the bare name and qualifies the other by its landmark', () => {
    const result = resolveNameCollisions([
      claim('a', 'Button', { instanceCount: 2, context: 'contentinfo' }),
      claim('b', 'Button', { instanceCount: 9 }),
    ]);
    expect(result).toEqual([
      { name: 'FooterButton', qualifier: 'in contentinfo', distinction: 'qualified' },
      { name: 'Button', qualifier: null, distinction: 'sole' },
    ]);
  });

  it('qualifies by a class token the winner lacks when the landmark does not tell them apart', () => {
    const result = resolveNameCollisions([
      claim('a', 'Card', { instanceCount: 9, classTokens: ['card'] }),
      claim('b', 'Card', { instanceCount: 2, classTokens: ['card', 'card-compact'] }),
    ]);
    expect(result[1]).toEqual({
      name: 'CardCompactCard',
      qualifier: 'class "card-compact"',
      distinction: 'qualified',
    });
  });

  it('uses a token that already ends with the base name as the whole name', () => {
    const result = resolveNameCollisions([
      claim('a', 'Button', { instanceCount: 9 }),
      claim('b', 'Button', { classTokens: ['icon-button'] }),
    ]);
    expect(result[1]?.name).toBe('IconButton');
  });

  it('falls back to an ordinal, skipping names already in use', () => {
    expect(
      names([
        claim('a', 'Card', { instanceCount: 3 }),
        claim('b', 'Card2'),
        claim('c', 'Card', { firstNode: 5 }),
      ]),
    ).toEqual(['Card', 'Card2', 'Card3']);
  });

  it('breaks a tie in frequency by document order, not by id', () => {
    expect(names([claim('z', 'Header', { firstNode: 1 }), claim('a', 'Header', { firstNode: 40 })])).toEqual([
      'Header',
      'Header2',
    ]);
  });

  it('never qualifies into a name another component already has', () => {
    const result = names([
      claim('a', 'Link', { instanceCount: 5 }),
      claim('b', 'Link', { context: 'contentinfo' }),
      claim('c', 'FooterLink', { instanceCount: 3 }),
    ]);
    expect(new Set(result).size).toBe(3);
    expect(result[1]).toBe('Link2');
  });
});

describe('identifiers', () => {
  it('splits any naming convention into words, dropping numbers', () => {
    expect(splitWords('product-card')).toEqual(['product', 'card']);
    expect(splitWords('product_card__3')).toEqual(['product', 'card']);
    expect(splitWords('productCard')).toEqual(['product', 'card']);
    expect(splitWords('HTMLButton')).toEqual(['html', 'button']);
  });

  it('builds PascalCase with abbreviations spelled out', () => {
    expect(toPascalCase(['btn', 'group'])).toBe('ButtonGroup');
    expect(toPascalCase(['2col', 'card'])).toBe('ColCard');
    expect(isPascalCase('ProductCard')).toBe(true);
    expect(isPascalCase('productCard')).toBe(false);
    expect(isPascalCase('Product Card')).toBe(false);
  });

  it('splits run-together words only at a known tail with a real head', () => {
    const known = new Set(['nav', 'item', 'table', 'sidebar']);
    expect(splitCompound('navitem', known)).toEqual(['nav', 'item']);
    expect(splitCompound('sphinxsidebar', known)).toEqual(['sphinx', 'sidebar']);
    expect(splitCompound('sortable', known)).toEqual(['sortable']);
  });

  it('gives the name to the most trusted rule before the most frequent component', () => {
    const result = resolveNameCollisions([
      claim('cards', 'Header', { instanceCount: 12, priority: 9 }),
      claim('banner', 'Header', { instanceCount: 1, priority: 2 }),
    ]);
    expect(result.map((r) => r.name)).toEqual(['Header2', 'Header']);
  });

  it('qualifies by a trait the winner lacks before an ordinal', () => {
    const result = resolveNameCollisions([
      claim('a', 'Card', { instanceCount: 9, traits: ['Text'] }),
      claim('b', 'Card', { traits: ['Link', 'Image'] }),
    ]);
    expect(result[1]).toEqual({ name: 'LinkCard', qualifier: 'shows link', distinction: 'qualified' });
  });

  it('qualifies by size when the content does not tell them apart', () => {
    const result = resolveNameCollisions([
      claim('a', 'Card', { instanceCount: 9, area: 100 }),
      claim('b', 'Card', { area: 250 }),
      claim('c', 'Card', { area: 40 }),
    ]);
    expect(result.slice(1)).toEqual([
      { name: 'LargeCard', qualifier: 'larger', distinction: 'qualified' },
      { name: 'SmallCard', qualifier: 'smaller', distinction: 'qualified' },
    ]);
  });

  it('qualifies by the label its instances agree on before a number: Button2 → FilterButton', () => {
    const result = resolveNameCollisions([
      claim('a', 'Button', { instanceCount: 9, text: { words: 'AddToCart', phrase: 'add to cart' } }),
      claim('b', 'Button', { instanceCount: 3, text: { words: 'Filter', phrase: 'filter' } }),
      claim('c', 'Button', { instanceCount: 2 }),
    ]);
    expect(result).toEqual([
      { name: 'Button', qualifier: null, distinction: 'sole' },
      { name: 'FilterButton', qualifier: 'label "filter"', distinction: 'qualified' },
      { name: 'Button2', qualifier: '#2', distinction: 'ordinal' },
    ]);
  });

  it('does not qualify by a label the winner shares or the name already starts with', () => {
    const text = { words: 'Next', phrase: 'next' };
    expect(names([claim('a', 'Button', { instanceCount: 9, text }), claim('b', 'Button', { text })])).toEqual(
      ['Button', 'Button2'],
    );
    expect(
      names([claim('a', 'NextButton', { instanceCount: 9 }), claim('b', 'NextButton', { text })]),
    ).toEqual(['NextButton', 'NextButton2']);
  });

  it('uses a token ending in a component word of its own as the whole name', () => {
    const result = resolveNameCollisions([
      claim('a', 'TableRow', { instanceCount: 9 }),
      claim('b', 'TableRow', { classTokens: ['timeline-item'] }),
    ]);
    expect(result[1]?.name).toBe('TimelineItem');
  });
});
