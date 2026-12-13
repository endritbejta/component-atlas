import { PALETTE, SELECTED_TINT_PERCENT, type PaletteRole } from './tokens';

/** WCAG 2.x minimums: body text, and large text or the parts of a control that identify it. */
export const AA_TEXT = 4.5;
export const AA_NON_TEXT = 3;

type Rgb = readonly [number, number, number];

function channels(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

/** `color-mix(in srgb, a p%, b)`: a channel-wise blend of the gamma-encoded values. */
function mix(a: Rgb, b: Rgb, percentOfA: number): Rgb {
  const share = percentOfA / 100;
  const blend = (index: 0 | 1 | 2) => a[index] * share + b[index] * (1 - share);
  return [blend(0), blend(1), blend(2)];
}

function luminance([red, green, blue]: Rgb): number {
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/** A surface the panel draws on: a palette colour, or the selected rows' tint of it. */
export type Surface = PaletteRole | 'selectedTint';

function surfaceRgb(surface: Surface): Rgb {
  return surface === 'selectedTint'
    ? mix(channels(PALETTE.primaryAccent), channels(PALETTE.mainBackground), SELECTED_TINT_PERCENT)
    : channels(PALETTE[surface]);
}

export function contrastRatio(foreground: Surface, background: Surface): number {
  const [lighter, darker] = [luminance(surfaceRgb(foreground)), luminance(surfaceRgb(background))].sort(
    (a, b) => b - a,
  ) as [number, number];
  return (lighter + 0.05) / (darker + 0.05);
}

export interface ContrastPair {
  readonly foreground: Surface;
  readonly background: Surface;
  readonly minimum: typeof AA_TEXT | typeof AA_NON_TEXT;
  /** Where the panel or overlay uses the pair. */
  readonly use: string;
}

/**
 * Every foreground-on-surface pairing the design uses. The test holds each to
 * its minimum, and docs/design/README.md tables them; a new pairing in the CSS
 * belongs here first.
 */
export const CONTRAST_PAIRS: readonly ContrastPair[] = [
  {
    foreground: 'primaryText',
    background: 'mainBackground',
    minimum: AA_TEXT,
    use: 'Body text, names, counts',
  },
  {
    foreground: 'primaryText',
    background: 'secondarySurface',
    minimum: AA_TEXT,
    use: 'Text in tiles, notices, search, hover rows',
  },
  { foreground: 'primaryText', background: 'elevatedSurface', minimum: AA_TEXT, use: 'Badges' },
  {
    foreground: 'primaryText',
    background: 'selectedTint',
    minimum: AA_TEXT,
    use: 'Selected row, variant and scan',
  },
  {
    foreground: 'primaryText',
    background: 'primaryAccent',
    minimum: AA_TEXT,
    use: 'Scan page, accent badges, switch thumb',
  },
  { foreground: 'primaryText', background: 'secondaryAccent', minimum: AA_TEXT, use: 'Scan page on hover' },
  { foreground: 'primaryText', background: 'error', minimum: AA_TEXT, use: 'Delete (danger) button' },
  {
    foreground: 'secondaryText',
    background: 'mainBackground',
    minimum: AA_TEXT,
    use: 'Types, labels, section titles',
  },
  {
    foreground: 'secondaryText',
    background: 'secondarySurface',
    minimum: AA_TEXT,
    use: 'Stat labels, placeholder, notes',
  },
  {
    foreground: 'primaryText',
    background: 'mainBackground',
    minimum: AA_NON_TEXT,
    use: 'Focus ring on the base surface',
  },
  {
    foreground: 'primaryText',
    background: 'secondarySurface',
    minimum: AA_NON_TEXT,
    use: 'Focus ring on the secondary surface',
  },
  {
    foreground: 'primaryText',
    background: 'selectedTint',
    minimum: AA_NON_TEXT,
    use: 'Focus ring on a selected row',
  },
  {
    foreground: 'secondaryText',
    background: 'mainBackground',
    minimum: AA_NON_TEXT,
    use: 'Switch track and thumb, off',
  },
];

/**
 * Pairings the fixed palette cannot make readable, which the design therefore
 * never uses for text; the test proves each really is under AA, so the rule
 * is not kept for nothing.
 */
export const AVOIDED_PAIRS: readonly ContrastPair[] = [
  {
    foreground: 'secondaryText',
    background: 'elevatedSurface',
    minimum: AA_TEXT,
    use: 'Secondary text on raised surfaces',
  },
  {
    foreground: 'secondaryText',
    background: 'selectedTint',
    minimum: AA_TEXT,
    use: 'Secondary text on the selection',
  },
  {
    foreground: 'secondaryText',
    background: 'primaryAccent',
    minimum: AA_TEXT,
    use: 'Secondary text on the accent',
  },
  { foreground: 'success', background: 'mainBackground', minimum: AA_TEXT, use: 'Status colours as text' },
  { foreground: 'warning', background: 'mainBackground', minimum: AA_TEXT, use: 'Status colours as text' },
  { foreground: 'error', background: 'mainBackground', minimum: AA_TEXT, use: 'Status colours as text' },
  {
    foreground: 'secondaryAccent',
    background: 'mainBackground',
    minimum: AA_NON_TEXT,
    use: 'Accent as a focus ring',
  },
];
