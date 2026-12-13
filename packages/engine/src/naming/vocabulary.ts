import type { ComponentCategory } from '@component-atlas/schema';

/**
 * The words naming reads (plan §6.9). Kept as data, apart from the rules,
 * so that extending the dictionary never touches rule logic.
 */

export interface VocabularyWord {
  readonly category: ComponentCategory;
  /**
   * A head noun too general to set the category on its own (`item`, `link`):
   * in `nav-item` the category comes from `nav`. Alone, it still names.
   */
  readonly generic?: true;
}

const words = (category: ComponentCategory, list: string, generic?: true): [string, VocabularyWord][] =>
  list.split(' ').map((word) => [word, generic ? { category, generic } : { category }]);

/** Component words of class tokens, test ids and custom-element tags (rule 5's dictionary, extended). */
export const VOCABULARY: ReadonlyMap<string, VocabularyWord> = new Map([
  ...words('card', 'card tile teaser widget product story post'),
  ...words('control', 'btn button cta chip toggle switch'),
  ...words('indicator', 'badge tag pill status rating stars star counter count label price'),
  ...words('layout', 'hero banner header footer sidebar navbar topbar toolbar section layout masthead'),
  ...words('navigation', 'nav navigation menu breadcrumb breadcrumbs pagination pager tabs tab tablist'),
  ...words('list-item', 'item entry row', true),
  ...words('navigation', 'link', true),
  ...words('content', 'toast alert notice callout admonition note tooltip popover table code snippet quote'),
  ...words('content', 'accordion carousel slider gallery message comment'),
  ...words('media', 'avatar logo icon image img thumbnail thumb media figure picture video'),
  ...words('form', 'input field search form select dropdown textarea combobox checkbox radio'),
  ...words('other', 'modal dialog drawer'),
]);

/**
 * Words that never name a component on their own: CSS-module roots, layout
 * scaffolding and framework boilerplate. A token made only of these
 * (`root`, `inner-wrapper`) is skipped by the class rules.
 */
export const NON_NAME_WORDS: ReadonlySet<string> = new Set(
  (
    'root wrapper wrap container inner outer holder content contents main base el element component ' +
    'block box group area body js clearfix col row cols rows grid flex left right top bottom first last ' +
    'odd even new old is has u c a b'
  ).split(' '),
);

/**
 * Words dropped from a name built from a token or test id: styling and
 * markup scaffolding (`main-navigation-item-styled` → MainNavigationItem).
 * Unlike NON_NAME_WORDS they never disqualify a token, only shorten it.
 */
export const DROPPED_NAME_WORDS: ReadonlySet<string> = new Set(
  'styled wrapper wrap inner outer container holder root el li div span ul ol'.split(' '),
);

export interface Noun {
  readonly name: string;
  readonly category: ComponentCategory;
}

const noun = (name: string, category: ComponentCategory): Noun => ({ name, category });

/** Rule 3: ARIA roles that name what they are (plan §6.9), before any class or content evidence. */
export const ROLE_NOUNS: Readonly<Record<string, Noun>> = {
  banner: noun('Header', 'layout'),
  contentinfo: noun('Footer', 'layout'),
  complementary: noun('Sidebar', 'layout'),
  main: noun('Main', 'layout'),
  region: noun('Section', 'layout'),
  search: noun('Search', 'form'),
  form: noun('Form', 'form'),
  navigation: noun('Navigation', 'navigation'),
  dialog: noun('Modal', 'other'),
  alertdialog: noun('Modal', 'other'),
  tablist: noun('Tabs', 'navigation'),
  tab: noun('Tab', 'navigation'),
  tabpanel: noun('TabPanel', 'content'),
  menu: noun('Menu', 'navigation'),
  menubar: noun('Menu', 'navigation'),
  menuitem: noun('MenuItem', 'navigation'),
  toolbar: noun('Toolbar', 'control'),
  button: noun('Button', 'control'),
  checkbox: noun('Checkbox', 'form'),
  radio: noun('Radio', 'form'),
  switch: noun('Switch', 'control'),
  textbox: noun('Input', 'form'),
  searchbox: noun('SearchField', 'form'),
  combobox: noun('Select', 'form'),
  listbox: noun('Select', 'form'),
  slider: noun('Slider', 'form'),
  spinbutton: noun('NumberInput', 'form'),
  progressbar: noun('ProgressBar', 'indicator'),
  tooltip: noun('Tooltip', 'content'),
  alert: noun('Alert', 'content'),
  status: noun('Status', 'indicator'),
  table: noun('Table', 'content'),
  grid: noun('Table', 'content'),
  row: noun('TableRow', 'list-item'),
  separator: noun('Divider', 'other'),
};

/**
 * Landmark roles whose noun only says "a part of the page", with the words
 * that say no more than the role does. A class naming any other layout or
 * navigation word (`navbar`, `toolbar`, `tabs`) says which part it is.
 */
export const GENERIC_LANDMARK_WORDS: Readonly<Record<string, ReadonlySet<string>>> = {
  navigation: new Set(['nav', 'navigation']),
  region: new Set(['section']),
};

/** Navigation landmarks recognised by their label or class: `nav[aria-label*=breadcrumb i]`. */
export const NAVIGATION_KINDS: readonly (readonly [pattern: RegExp, noun: Noun])[] = [
  [/breadcrumb/i, noun('Breadcrumb', 'navigation')],
  [/paginat|pager/i, noun('Pagination', 'navigation')],
];

/** Rule 7, the fallback: what a tag is, when nothing better is known. */
export const TAG_NOUNS: Readonly<Record<string, Noun>> = {
  a: noun('Link', 'navigation'),
  li: noun('ListItem', 'list-item'),
  dt: noun('Term', 'content'),
  dd: noun('Definition', 'content'),
  tr: noun('TableRow', 'list-item'),
  td: noun('TableCell', 'content'),
  th: noun('TableHeader', 'content'),
  button: noun('Button', 'control'),
  input: noun('Input', 'form'),
  select: noun('Select', 'form'),
  textarea: noun('TextArea', 'form'),
  label: noun('Label', 'form'),
  fieldset: noun('Fieldset', 'form'),
  form: noun('Form', 'form'),
  img: noun('Image', 'media'),
  picture: noun('Image', 'media'),
  svg: noun('Icon', 'media'),
  i: noun('Icon', 'media'),
  video: noun('Video', 'media'),
  canvas: noun('Chart', 'media'),
  iframe: noun('Embed', 'media'),
  figure: noun('Figure', 'media'),
  h1: noun('Heading', 'content'),
  h2: noun('Heading', 'content'),
  h3: noun('Heading', 'content'),
  h4: noun('Heading', 'content'),
  h5: noun('Heading', 'content'),
  h6: noun('Heading', 'content'),
  p: noun('Paragraph', 'content'),
  blockquote: noun('Quote', 'content'),
  pre: noun('CodeBlock', 'content'),
  code: noun('Code', 'content'),
  table: noun('Table', 'content'),
  ul: noun('List', 'content'),
  ol: noun('List', 'content'),
  dl: noun('DefinitionList', 'content'),
  details: noun('Disclosure', 'content'),
  article: noun('Card', 'card'),
  section: noun('Section', 'layout'),
  header: noun('Header', 'layout'),
  footer: noun('Footer', 'layout'),
  aside: noun('Sidebar', 'layout'),
  nav: noun('Navigation', 'navigation'),
  hr: noun('Divider', 'other'),
  span: noun('Text', 'content'),
  small: noun('Text', 'content'),
  strong: noun('Text', 'content'),
  b: noun('Text', 'content'),
  em: noun('Text', 'content'),
};

/** The fallback's fallback: a generic element nothing else describes. */
export const BLOCK_NOUN: Noun = noun('Block', 'other');

/** Prefixes for a component that sits in a landmark: `FooterLink`, `NavItem`. */
export const CONTEXT_PREFIXES: Readonly<Record<string, string>> = {
  navigation: 'Nav',
  banner: 'Header',
  contentinfo: 'Footer',
  complementary: 'Sidebar',
  dialog: 'Modal',
  search: 'Search',
};

/**
 * Call-to-action phrases of a product card (plan §6.9), in the ten most
 * common site languages. Matched against the start of a control's text
 * sample, lower-cased.
 */
export const PRODUCT_CTA =
  /^(?:add to (?:cart|basket|bag)|buy(?: now)?|in den warenkorb|ajouter au panier|añadir al carrito|aggiungi al carrello|adicionar ao carrinho|toevoegen aan winkelwagen|dodaj do koszyka|в корзину|カートに入れる|加入购物车)/u;
