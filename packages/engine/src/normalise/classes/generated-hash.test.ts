import { describe, expect, it } from 'vitest';
import { isGeneratedHash } from './generated-hash';

// Real class names from fixtures/pages, unless they are the plan's examples.
const HASHES = [
  'kBzEaZ', // styled-components style class (plan example)
  'a1b2c3d', // plan example
  'x7Gh2', // CSS Modules hash on its own
  'eUixcX', // case flips every letter or two
  'ewmvhB', // ends in a lone capital
  'brqMig', // vowelless camel-case piece
  'enDfsg',
  'sx-31pjnn', // digits, then letters
  'wp-container-core-group-is-layout-28f84493',
  'jsx-2918372',
  '___9ctc0p0',
];

const WORDS = [
  'product-tile',
  'btn-primary',
  'heading2', // a word with a number on one end
  'col12',
  'text-2xl',
  'h264',
  'base64',
  'ProductCard',
  'productCard',
  'HTMLParser',
  'parseURL',
  'navBar',
  'btnLarge', // allowlisted abbreviation
  'imgWrap',
  'srcSet',
  'tmplHomePage',
  'MuiDataGrid-cell',
  'respArchListImg',
  'notranslate',
  'woocommerce-Price-currencySymbol',
  'attachment-card-block-16x9', // short segments are never hashes
  'VPSidebarGroup',
];

describe('isGeneratedHash', () => {
  it.each(HASHES)('flags %s', (className) => {
    expect(isGeneratedHash(className)).toBe(true);
  });

  it.each(WORDS)('keeps %s', (className) => {
    expect(isGeneratedHash(className)).toBe(false);
  });

  // Known misses, kept here so a detector change that fixes them shows up.
  it.each(['erovmj', 'hygVWX', 'csOpzq'])(
    'misses styled-components hash %s, which reads like a word',
    (className) => {
      expect(isGeneratedHash(className)).toBe(false);
    },
  );

  it.each(['defaultBg', 'btnSm', 'csstransforms3d'])(
    'wrongly flags %s: a one-letter camel-case hump or digits inside a word',
    (className) => {
      expect(isGeneratedHash(className)).toBe(true);
    },
  );
});
