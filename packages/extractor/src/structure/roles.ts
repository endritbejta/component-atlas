/**
 * ARIA roles: the explicit `role` attribute when present, else the implicit
 * role from HTML-AAM, reduced to what the engine uses to tell components apart.
 */

const IMPLICIT_BY_TAG: Readonly<Record<string, string>> = {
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

const INPUT_ROLES: Readonly<Record<string, string>> = {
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

/** <header> and <footer> are page landmarks only outside these. */
export const SECTIONING_TAGS = new Set(['article', 'aside', 'main', 'nav', 'section']);

/**
 * @param insideSectioning whether an ancestor is a sectioning element, which
 *   demotes <header>/<footer> from banner/contentinfo to no role
 */
export function resolveRole(element: Element, insideSectioning: boolean): string | null {
  const explicit = element.getAttribute('role')?.trim().split(/\s+/, 1)[0];
  if (explicit) return explicit.toLowerCase();

  const tag = element.localName;
  switch (tag) {
    case 'a':
    case 'area':
      return element.hasAttribute('href') ? 'link' : null;
    case 'img':
      return element.getAttribute('alt') === '' ? 'presentation' : 'img';
    case 'input': {
      const type = (element.getAttribute('type') ?? 'text').toLowerCase();
      return INPUT_ROLES[type] ?? null;
    }
    case 'select':
      return element.hasAttribute('multiple') || Number(element.getAttribute('size')) > 1
        ? 'listbox'
        : 'combobox';
    case 'section':
      return element.hasAttribute('aria-label') || element.hasAttribute('aria-labelledby') ? 'region' : null;
    case 'header':
      return insideSectioning ? null : 'banner';
    case 'footer':
      return insideSectioning ? null : 'contentinfo';
    default:
      return IMPLICIT_BY_TAG[tag] ?? null;
  }
}
