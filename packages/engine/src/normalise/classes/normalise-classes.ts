import { STATE_CLASSES } from '../../config';
import { isGeneratedHash } from './generated-hash';
import { isUtilityClass } from './utility';

/**
 * Class normalisation (plan §6.2). Raw class lists mix four kinds of
 * information: component names a person wrote (`product-tile`), variant
 * flags (`card--featured`, `is-active`), source identities stamped by a
 * build (`sc-bdfBwQ`, `svelte-1a2b3c`) and noise (Tailwind utilities,
 * style hashes). Each rule below recognises one convention and says what the
 * class contributes; the first matching rule wins, so order matters.
 */

export type ClassKind =
  'css-in-js' | 'framework-scope' | 'css-module' | 'state' | 'utility' | 'generated' | 'bem' | 'human';

/** What one class contributes. A class contributes nothing when every field is absent. */
export interface ClassFacet {
  /** A name for the component or its part, fed to class similarity and naming. */
  readonly token?: string;
  /** A variant flag. */
  readonly modifier?: string;
  /** A source identity: elements sharing one were rendered by the same component. */
  readonly scope?: string;
}

interface ClassRule {
  readonly kind: ClassKind;
  /** The class's facet, or null when the rule does not apply. */
  readonly apply: (className: string) => ClassFacet | null;
}

const CSS_IN_JS = /^(?:sc-[A-Za-z0-9]+|css-[a-z0-9]+(?:-[A-Za-z0-9_]+)?|jsx-\d+|emotion-\d+)$/;
/** styled-components with its Babel/SWC plugin: `[file]-styles__[Component]-sc-[id]-[n]`. */
const STYLED_DISPLAY_NAME = /^(?:[\w-]+?__)?([A-Z][A-Za-z0-9]*)-sc-([0-9a-z]+)-\d+$/;
const FRAMEWORK_SCOPE = /^(?:svelte-[a-z0-9]{4,}|data-v-[0-9a-f]{6,}|_ng(?:content|host)-[\w-]+)$/;
/**
 * `[name]_[local]__[hash]`, the default of Next.js and css-loader. The name is
 * the file (`product-card`), the local may itself be BEM (`button--primary`),
 * and the base64 hash can contain `_` and `-` (`tag___4XRl`, `icon__P8Ut_`).
 */
const CSS_MODULE = /^([A-Za-z][A-Za-z0-9-]*)_([A-Za-z][\w-]*)__([\w-]{5,8})$/;
/** `[hash]_[local]`, as Vite-style builds emit them: `ImRUSq_root`, `_5k-xcq_card`. */
const HASH_PREFIXED_MODULE = /^([\w-]{6,7})_([A-Za-z][A-Za-z0-9-]*)$/;
const STATE_PREFIX = /^(?:is|has)-([a-z][a-z0-9-]*)$/;
/** `block`, `block__element`, `block--modifier`, `block__element--modifier`, segments kebab-case. */
const BEM =
  /^([a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:__[a-z0-9]+(?:-[a-z0-9]+)*)?)(?:--([a-z0-9]+(?:-[a-z0-9]+)*))?$/i;

export const CLASS_RULES: readonly ClassRule[] = [
  { kind: 'css-in-js', apply: (c) => (CSS_IN_JS.test(c) ? { scope: c } : null) },
  {
    kind: 'css-in-js',
    apply: (c) => {
      const [, component, id] = STYLED_DISPLAY_NAME.exec(c) ?? [];
      // The component name is the best token a styled-components page offers; `Styled` is the library's suffix.
      return component && id ? { token: kebab(component.replace(/Styled$/, '')), scope: `sc-${id}` } : null;
    },
  },
  { kind: 'framework-scope', apply: (c) => (FRAMEWORK_SCOPE.test(c) ? { scope: c } : null) },
  {
    kind: 'css-module',
    apply: (c) => {
      const match = CSS_MODULE.exec(c);
      const [, module, local, hash] = match ?? [];
      // A plain lower-case word after `__` is a BEM element, not a hash: `card_title__large`.
      if (!module || !local || !hash || /^[a-z]+$/.test(hash)) return null;
      const [element = local, modifier] = local.split('--', 2);
      const token = `${module.toLowerCase()}-${element.toLowerCase()}`;
      return modifier ? { token, modifier: modifier.toLowerCase(), scope: module } : { token, scope: module };
    },
  },
  {
    kind: 'css-module',
    apply: (c) => {
      const [, hash, local] = HASH_PREFIXED_MODULE.exec(c) ?? [];
      // A word before the `_` is a snake_case class (`price_color`), not a hash.
      if (!hash || !local || /^[A-Z]?[a-z]+$/.test(hash)) return null;
      return { token: local.toLowerCase(), scope: hash };
    },
  },
  {
    kind: 'state',
    apply: (c) => {
      const prefixed = STATE_PREFIX.exec(c)?.[1];
      if (prefixed) return { modifier: prefixed };
      return STATE_CLASSES.has(c) ? { modifier: c } : null;
    },
  },
  { kind: 'utility', apply: (c) => (isUtilityClass(c) ? {} : null) },
  { kind: 'generated', apply: (c) => (isGeneratedHash(c) ? {} : null) },
  {
    kind: 'bem',
    apply: (c) => {
      if (!c.includes('__') && !c.includes('--')) return null;
      const [, block, modifier] = BEM.exec(c) ?? [];
      if (!block) return null;
      return modifier
        ? { token: lowerCaseWords(block), modifier: lowerCaseWords(modifier) }
        : { token: lowerCaseWords(block) };
    },
  },
  { kind: 'human', apply: (c) => ({ token: lowerCaseWords(c) }) },
];

/** A segment written as cased words: `MuiListItem`, `btnLarge`. Every word after the first has 3+ letters. */
const CASED_WORDS = /^[A-Za-z][a-z]+(?:[A-Z][a-z]{2,})+$/;

/**
 * Lower-cases a class name, keeping the word breaks of segments written in
 * PascalCase or camelCase as hyphens: `MuiListItem-root` → `mui-list-item-root`.
 * A design system that glues its prefix to the component's name (`Mui`)
 * then reads like one that hyphenates it (`va-`), so naming can drop the
 * prefix and keep the name. Capitals that do not break words (`hYgvWx`, a
 * hash; `XMLHttp`) are lower-cased in place, as before.
 */
export function lowerCaseWords(className: string): string {
  return className
    .split(/([-_]+)/)
    .map((segment) => (CASED_WORDS.test(segment) ? segment.replace(/([a-z])([A-Z])/g, '$1-$2') : segment))
    .join('')
    .toLowerCase();
}

/** The first rule that applies. The last rule (`human`) always applies. */
export function classifyClass(className: string): { kind: ClassKind; facet: ClassFacet } {
  for (const rule of CLASS_RULES) {
    const facet = rule.apply(className);
    if (facet) return { kind: rule.kind, facet };
  }
  return { kind: 'human', facet: { token: lowerCaseWords(className) } };
}

export interface NormalisedClasses {
  /** Sorted, unique. */
  readonly tokens: readonly string[];
  readonly modifiers: readonly string[];
  /** Scope ids from classes merged with the snapshot's attribute-borne ones (`data-v-*`, `_ngcontent-*`). */
  readonly scopes: readonly string[];
}

export function normaliseClasses(
  classes: readonly string[],
  snapshotScopes: readonly string[] = [],
): NormalisedClasses {
  const tokens = new Set<string>();
  const modifiers = new Set<string>();
  const scopes = new Set<string>(snapshotScopes);
  for (const className of classes) {
    const { token, modifier, scope } = classifyClass(className).facet;
    if (token !== undefined) tokens.add(token);
    if (modifier !== undefined) modifiers.add(modifier);
    if (scope !== undefined) scopes.add(scope);
  }
  foldSuffixModifiers(tokens, modifiers);
  return { tokens: sorted(tokens), modifiers: sorted(modifiers), scopes: sorted(scopes) };
}

/**
 * Bootstrap-style modifiers: a token that extends another token of the same
 * element by `-suffix` (`btn btn-primary`, `badge badge-danger`) is a variant
 * of that block, as `btn--primary` would be in BEM. Folded after every class
 * is read, because the block may come after its modifier in the list.
 */
function foldSuffixModifiers(tokens: Set<string>, modifiers: Set<string>): void {
  const blocks = [...tokens];
  for (const token of blocks) {
    const block = blocks.find((other) => other !== token && token.startsWith(`${other}-`));
    if (block === undefined) continue;
    tokens.delete(token);
    modifiers.add(token.slice(block.length + 1));
  }
}

const sorted = (values: Set<string>): string[] => [...values].sort();

/** `ProductCard` → `product-card`. */
const kebab = (name: string): string => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
