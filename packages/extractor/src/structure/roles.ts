import { IMPLICIT_ROLE_BY_TAG, INPUT_ROLE_BY_TYPE } from '@component-atlas/schema';

/**
 * ARIA roles: the explicit `role` attribute when present, else the implicit
 * role from HTML-AAM, reduced to what the engine uses to tell components apart.
 */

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
      return INPUT_ROLE_BY_TYPE[type] ?? null;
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
      return IMPLICIT_ROLE_BY_TAG[tag] ?? null;
  }
}
