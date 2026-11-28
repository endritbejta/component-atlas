/**
 * ARIA role groups shared by the extractor (which styles these nodes in
 * pass 2) and the engine (which treats them as landmarks and interactive
 * candidates). One list, so both sides agree on what a landmark is.
 */

/** Page regions: kept as components even when they occur once. */
export const LANDMARK_ROLES: ReadonlySet<string> = new Set([
  'banner',
  'complementary',
  'contentinfo',
  'dialog',
  'form',
  'main',
  'navigation',
  'region',
  'search',
]);

/** Roles of elements a user operates directly. */
export const INTERACTIVE_ROLES: ReadonlySet<string> = new Set([
  'button',
  'checkbox',
  'combobox',
  'link',
  'listbox',
  'menuitem',
  'option',
  'radio',
  'searchbox',
  'slider',
  'spinbutton',
  'switch',
  'tab',
  'textbox',
]);

/** Implicit role by tag, for tags whose role does not depend on attributes (HTML-AAM). */
export const IMPLICIT_ROLE_BY_TAG: Readonly<Record<string, string>> = {
  article: 'article',
  aside: 'complementary',
  button: 'button',
  details: 'group',
  dialog: 'dialog',
  fieldset: 'group',
  figure: 'figure',
  form: 'form',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  h4: 'heading',
  h5: 'heading',
  h6: 'heading',
  hr: 'separator',
  li: 'listitem',
  main: 'main',
  menu: 'list',
  nav: 'navigation',
  ol: 'list',
  optgroup: 'group',
  option: 'option',
  output: 'status',
  progress: 'progressbar',
  search: 'search',
  table: 'table',
  tbody: 'rowgroup',
  td: 'cell',
  textarea: 'textbox',
  tfoot: 'rowgroup',
  th: 'columnheader',
  thead: 'rowgroup',
  tr: 'row',
  ul: 'list',
};

/** Implicit role of an <input> by its `type`. */
export const INPUT_ROLE_BY_TYPE: Readonly<Record<string, string>> = {
  button: 'button',
  checkbox: 'checkbox',
  email: 'textbox',
  image: 'button',
  number: 'spinbutton',
  radio: 'radio',
  range: 'slider',
  reset: 'button',
  search: 'searchbox',
  submit: 'button',
  tel: 'textbox',
  text: 'textbox',
  url: 'textbox',
};

/**
 * Roles a tag can have implicitly once attributes are considered (an <a> is a
 * link only with href, an <img> is presentation with alt=""). Lets the engine
 * tell an explicit role (`div[role=button]`) from one the tag implies.
 */
export const CONDITIONAL_ROLES_BY_TAG: Readonly<Record<string, readonly string[]>> = {
  a: ['link'],
  area: ['link'],
  img: ['img', 'presentation'],
  input: [...new Set(Object.values(INPUT_ROLE_BY_TYPE))],
  select: ['combobox', 'listbox'],
  section: ['region'],
  header: ['banner'],
  footer: ['contentinfo'],
};
