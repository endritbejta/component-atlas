import type { BackgroundImageKind, CursorKind, RadiusBucket, WidthRelation } from '@component-atlas/schema';
import { COMMON_FRACTIONS, FILL_TOLERANCE, FRACTION_TOLERANCE, SPACING_STEP_PX } from '../config';

/**
 * Quantisers for the style vector. Each one maps a computed value onto a
 * coarse scale, so sub-pixel layout and rounding noise disappear and two
 * instances of one component produce the same vector.
 */

/** `"12.5px"` → 12.5; anything unparsable (`auto`, `normal`) → 0. */
export const parsePx = (value: string): number => {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Padding and gap: nearest multiple of 4 px. */
export const roundSpacing = (px: number): number => Math.round(px / SPACING_STEP_PX) * SPACING_STEP_PX;

/**
 * Resolves one corner radius (`"8px"`, `"50%"`, `"8px 4px"` for elliptical
 * corners) against the box, in px. Elliptical corners use the horizontal radius.
 */
export function resolveRadius(value: string, width: number, height: number): number {
  const horizontal = value.trim().split(/\s+/, 1)[0] ?? '0';
  if (horizontal.endsWith('%')) return (parsePx(horizontal) / 100) * Math.min(width, height);
  return parsePx(horizontal);
}

/** A radius of at least half the shorter side draws a pill (or a circle). */
export function radiusBucket(radiusPx: number, width: number, height: number): RadiusBucket {
  const shorter = Math.min(width, height);
  if (radiusPx < 0.5) return '0';
  if (shorter > 0 && radiusPx >= shorter / 2 - 0.5) return 'pill';
  if (radiusPx <= 4) return '1-4';
  if (radiusPx <= 12) return '5-12';
  return '13+';
}

export const hasBoxShadow = (value: string): boolean => value !== '' && value !== 'none';

export function backgroundImageKind(value: string): BackgroundImageKind {
  if (value === '' || value === 'none') return 'none';
  return value.includes('gradient(') ? 'gradient' : 'url';
}

/** `display` plus the flex direction for flex boxes: `flex-col`, `inline-flex-row-reverse`. */
export function displayToken(display: string, flexDirection: string): string {
  if (display !== 'flex' && display !== 'inline-flex') return display;
  const direction = flexDirection.startsWith('column') ? 'col' : 'row';
  return `${display}-${direction}${flexDirection.endsWith('-reverse') ? '-reverse' : ''}`;
}

/** 650 → 700; `bold` and other keywords come out of getComputedStyle as numbers already. */
export const fontWeightHundreds = (value: string): number =>
  Math.round(Number.parseFloat(value) / 100) * 100 || 400;

/** `"Inter Variable", system-ui, sans-serif` → `inter variable`. */
export function firstFontFamily(value: string): string {
  const first = value.split(',', 1)[0] ?? '';
  return first
    .trim()
    .replace(/^["']|["']$/g, '')
    .toLowerCase();
}

/** line-height as a ratio of font size, to 0.1; null for `normal`, whose ratio depends on the font. */
export function lineHeightRatio(lineHeight: string, fontSizePx: number): number | null {
  if (lineHeight === 'normal' || fontSizePx <= 0) return null;
  return Math.round((parsePx(lineHeight) / fontSizePx) * 10) / 10;
}

const CURSOR_KINDS = new Set<string>(['pointer', 'text', 'not-allowed']);

/** Everything that is not pointer, text or not-allowed behaves like the default cursor for our purposes. */
export const cursorKind = (value: string): CursorKind =>
  CURSOR_KINDS.has(value) ? (value as CursorKind) : 'default';

/** How the element's width relates to its parent's content box. */
export function widthRelation(width: number, parentContentWidth: number): WidthRelation {
  if (parentContentWidth <= 0 || width <= 0) return 'intrinsic';
  const ratio = width / parentContentWidth;
  if (Math.abs(ratio - 1) <= FILL_TOLERANCE) return 'fill';
  if (COMMON_FRACTIONS.some((fraction) => Math.abs(ratio - fraction) <= FRACTION_TOLERANCE))
    return 'fraction';
  return 'intrinsic';
}

/** Aspect ratio in whole log₂ steps: 0 is square-ish, 1 is about 2:1, -1 about 1:2. */
export function aspectStep(width: number, height: number): number | null {
  if (width <= 0 || height <= 0) return null;
  // `|| 0` turns -0 into 0, which JSON would print as 0 anyway but toEqual would not.
  return Math.round(Math.log2(width / height)) || 0;
}

/** Opacity to two decimals. */
export const roundOpacity = (value: string): number => {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 1;
};
