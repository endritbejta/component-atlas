import { describe, expect, it } from 'vitest';
import {
  classifyClass,
  lowerCaseWords,
  normaliseClasses,
  type ClassFacet,
  type ClassKind,
} from './normalise-classes';

// Every row is a real class name from fixtures/pages unless marked otherwise.
const CASES: readonly (readonly [className: string, kind: ClassKind, facet: ClassFacet])[] = [
  // CSS Modules: [name]_[local]__[hash] → token name-local, scope name.
  ['Card_title__x7Gh2', 'css-module', { token: 'card-title', scope: 'Card' }], // plan example
  [
    'product-card_card-wrapper__eXXBl',
    'css-module',
    { token: 'product-card-card-wrapper', scope: 'product-card' },
  ],
  [
    'product-price_compare-at-price___J981',
    'css-module',
    { token: 'product-price-compare-at-price', scope: 'product-price' },
  ],
  [
    'wishlist-button_icon-container__P8Ut_',
    'css-module',
    { token: 'wishlist-button-icon-container', scope: 'wishlist-button' },
  ],
  [
    'button_button--primary__rP_yN',
    'css-module',
    { token: 'button-button', modifier: 'primary', scope: 'button' },
  ],
  // Hash-prefixed modules: [hash]_[local].
  ['ImRUSq_root', 'css-module', { token: 'root', scope: 'ImRUSq' }],
  ['_5k-xcq_card', 'css-module', { token: 'card', scope: '_5k-xcq' }],
  ['M31rWW_ingredientButton', 'css-module', { token: 'ingredientbutton', scope: 'M31rWW' }],
  // BEM: block__element--modifier → token block__element, modifier.
  ['card__title--featured', 'bem', { token: 'card__title', modifier: 'featured' }], // plan example
  ['c-promo-card--has-media', 'bem', { token: 'c-promo-card', modifier: 'has-media' }],
  ['loop-card__meta-item', 'bem', { token: 'loop-card__meta-item' }],
  ['woocommerce-loop-product__link', 'bem', { token: 'woocommerce-loop-product__link' }],
  // styled-components, Emotion, styled-jsx: scope id only.
  ['sc-bdfBwQ', 'css-in-js', { scope: 'sc-bdfBwQ' }],
  ['css-1x2y3z', 'css-in-js', { scope: 'css-1x2y3z' }],
  ['css-iguwhy', 'css-in-js', { scope: 'css-iguwhy' }],
  ['jsx-2918372', 'css-in-js', { scope: 'jsx-2918372' }],
  // styled-components display names keep the component name.
  [
    'IndexCard-styles__IndexCardStyled-sc-3a0d8802-0',
    'css-in-js',
    { token: 'index-card', scope: 'sc-3a0d8802' },
  ],
  // Framework scopes.
  ['svelte-1dx26b8', 'framework-scope', { scope: 'svelte-1dx26b8' }],
  // State flags are variant signals.
  ['is-active', 'state', { modifier: 'active' }],
  ['selected', 'state', { modifier: 'selected' }],
  // Tailwind and Bootstrap utilities: ignored.
  ['px-4', 'utility', {}],
  ['bg-blue-600', 'utility', {}],
  ['md:flex', 'utility', {}],
  ['w-1/2', 'utility', {}],
  ['h-(--height)', 'utility', {}],
  ['text-muted-foreground', 'utility', {}],
  ['transition-all', 'utility', {}],
  ['ease-in-out', 'utility', {}],
  ['rounded-lg', 'utility', {}],
  ['-mt-2', 'utility', {}],
  ['col-md-3', 'utility', {}],
  ['d-flex', 'utility', {}],
  ['@container', 'utility', {}],
  // Human-written names: kept, lower-cased, cased words split at their capitals.
  ['product-tile', 'human', { token: 'product-tile' }],
  ['btn-primary', 'human', { token: 'btn-primary' }],
  ['flex-item', 'human', { token: 'flex-item' }],
  ['MuiChip-root', 'human', { token: 'mui-chip-root' }],
  ['MuiListItem-root', 'human', { token: 'mui-list-item-root' }],
  ['product_pod', 'human', { token: 'product_pod' }],
  ['respArchListImg', 'human', { token: 'resp-arch-list-img' }],
  ['MuiButton__label', 'bem', { token: 'mui-button__label' }], // synthetic
  // Generated hashes: dropped.
  ['kBzEaZ', 'generated', {}],
  ['a1b2c3d', 'generated', {}],
  ['post-3192519', 'generated', {}],
];

describe('classifyClass', () => {
  it.each(CASES)('%s is %s', (className, kind, facet) => {
    expect(classifyClass(className)).toEqual({ kind, facet });
  });
});

describe('normaliseClasses', () => {
  it('sorts and de-duplicates tokens, modifiers and scopes', () => {
    const result = normaliseClasses([
      'card',
      'card--featured',
      'card',
      'is-active',
      'sc-abcd',
      'px-4',
      'kBzEaZ',
    ]);
    expect(result).toEqual({ tokens: ['card'], modifiers: ['active', 'featured'], scopes: ['sc-abcd'] });
  });

  it('merges attribute-borne scope ids from the snapshot with class-borne ones', () => {
    const result = normaliseClasses(['svelte-1a2b3c'], ['data-v-7ba5bd90', 'svelte-1a2b3c']);
    expect(result.scopes).toEqual(['data-v-7ba5bd90', 'svelte-1a2b3c']);
  });

  it('folds Bootstrap-style modifiers into their block: `btn btn-primary` is `btn` + primary', () => {
    expect(normaliseClasses(['btn-primary', 'btn', 'btn-sm', 'navbar-badge'])).toEqual({
      tokens: ['btn', 'navbar-badge'],
      modifiers: ['primary', 'sm'],
      scopes: [],
    });
  });

  it('gives a list of only noise no tokens at all', () => {
    expect(normaliseClasses(['flex', 'items-center', 'gap-2', 'hEhfIe'])).toEqual({
      tokens: [],
      modifiers: [],
      scopes: [],
    });
  });
});

describe('lowerCaseWords', () => {
  it('keeps the word breaks of PascalCase and camelCase segments as hyphens', () => {
    expect(lowerCaseWords('MuiOutlinedInput-notchedOutline')).toBe('mui-outlined-input-notched-outline');
    expect(lowerCaseWords('navBar')).toBe('nav-bar');
  });

  it('lower-cases capitals that do not break words in place: hashes, acronyms, one-letter words', () => {
    expect(lowerCaseWords('hYgvWx')).toBe('hygvwx');
    expect(lowerCaseWords('XMLHttp')).toBe('xmlhttp');
    expect(lowerCaseWords('iPhone-case')).toBe('iphone-case');
    expect(lowerCaseWords('MuiGrid2-root')).toBe('muigrid2-root');
  });

  it('leaves names already lower case as they are', () => {
    expect(lowerCaseWords('product-card__title')).toBe('product-card__title');
  });
});
