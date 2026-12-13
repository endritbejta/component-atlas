/**
 * Butter Bloom: the extension's one design source. The palette is the only
 * place a colour literal may appear in `src` (`design-tokens.test.ts` fails on
 * any other); everything else reaches it through the semantic custom
 * properties below, in the side panel (`:root`) and in the page overlay's
 * shadow root (`:host`) alike.
 */

/** The fixed palette, by role. Never edit a value: contrast pairings are chosen around these. */
export const PALETTE = {
  mainBackground: '#FFFCF4',
  secondarySurface: '#FFF7E5',
  elevatedSurface: '#F7EBCF',
  primaryAccent: '#F5C84C',
  secondaryAccent: '#E9AC25',
  primaryText: '#17191F',
  secondaryText: '#74716A',
  border: '#E9DFC9',
  success: '#35A879',
  warning: '#D88B32',
  error: '#D95C5C',
} as const satisfies Record<string, `#${string}`>;

export type PaletteRole = keyof typeof PALETTE;

/**
 * How much primary accent the selected row's tint holds. Subtle on purpose: the
 * pinned row adds a solid accent bar, so the tint only has to say "this one".
 */
export const SELECTED_TINT_PERCENT = 22;

/**
 * Semantic colours. Components use these, never `--palette-*`. Contrast rules
 * (checked by `design-tokens.test.ts`, tabled in docs/design/README.md):
 * secondary text sits only on the base and secondary surfaces; status colours
 * are bars, dots and borders, never text; the focus ring is primary text,
 * because the accents are too light to be seen against the surfaces.
 */
export const COLOR_TOKENS = {
  'surface-base': 'var(--palette-main-background)',
  'surface-secondary': 'var(--palette-secondary-surface)',
  'surface-raised': 'var(--palette-elevated-surface)',
  'surface-hover': 'var(--palette-secondary-surface)',
  'surface-selected': `color-mix(in srgb, var(--palette-primary-accent) ${SELECTED_TINT_PERCENT}%, var(--palette-main-background))`,
  accent: 'var(--palette-primary-accent)',
  'accent-strong': 'var(--palette-secondary-accent)',
  'text-primary': 'var(--palette-primary-text)',
  'text-secondary': 'var(--palette-secondary-text)',
  'text-on-accent': 'var(--palette-primary-text)',
  border: 'var(--palette-border)',
  'focus-ring': 'var(--palette-primary-text)',
  'status-success': 'var(--palette-success)',
  'status-warning': 'var(--palette-warning)',
  'status-error': 'var(--palette-error)',
  /** Info has no palette colour of its own; the secondary accent marks it, as a bar only. */
  'status-info': 'var(--palette-secondary-accent)',
} as const;

/** Spacing, radius, type and elevation scales. */
export const SCALE_TOKENS = {
  'space-1': '4px',
  'space-2': '6px',
  'space-3': '8px',
  'space-4': '12px',
  'space-5': '16px',
  'space-6': '24px',

  'radius-sm': '4px',
  'radius-md': '6px',
  'radius-lg': '8px',
  'radius-pill': '999px',

  'font-sans': 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  'font-mono': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  'font-size-xs': '10px',
  'font-size-sm': '11px',
  'font-size-md': '12px',
  'font-size-lg': '13px',
  'font-size-xl': '15px',
  'font-weight-regular': '400',
  'font-weight-medium': '500',
  'font-weight-bold': '600',
  'line-height': '1.4',

  'border-width': '1px',
  'focus-width': '2px',
  'control-height': '28px',
  'shadow-raised': '0 1px 2px color-mix(in srgb, var(--palette-primary-text) 8%, transparent)',
} as const;

export type ColorToken = keyof typeof COLOR_TOKENS;
export type ScaleToken = keyof typeof SCALE_TOKENS;

/** `mainBackground` → `main-background`. */
const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** Every custom property the design defines, palette first. */
export function tokenDeclarations(): Readonly<Record<string, string>> {
  const entries: [string, string][] = [
    ...Object.entries(PALETTE).map(([role, hex]): [string, string] => [`--palette-${kebab(role)}`, hex]),
    ...Object.entries({ ...COLOR_TOKENS, ...SCALE_TOKENS }).map(([name, value]): [string, string] => [
      `--${name}`,
      value,
    ]),
  ];
  return Object.fromEntries(entries);
}

/**
 * The tokens as one rule for the panel document (`:root`) and the overlay's
 * shadow root. There they go on the host's children, not the host: page rules
 * can match the host element (and outrank `:host`), never what is inside it.
 */
export const TOKENS_CSS = `:root, :host > * {\n${Object.entries(tokenDeclarations())
  .map(([property, value]) => `  ${property}: ${value};`)
  .join('\n')}\n}\n`;

/** A stylesheet of the tokens, for `adoptedStyleSheets`: no <style> element, so no page CSP applies. */
export function tokensStyleSheet(): CSSStyleSheet {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(TOKENS_CSS);
  return sheet;
}
