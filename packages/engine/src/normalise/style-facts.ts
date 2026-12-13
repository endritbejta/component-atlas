import type { StyleVector } from '@component-atlas/schema';
import { COLOUR_LEVELS } from '../config';
import { parseColour } from './colour';

/**
 * Questions the rules ask of a quantised style vector. A node without one was
 * skipped by pass 2 (unique structure, not a landmark, not interactive); the
 * rules treat it as unstyled, which is what such nodes almost always are.
 */

/** Paints or spaces a box: a visible background, border, shadow, rounded corners or padding (plan §6.4). */
export function hasBoxStyle(style: StyleVector | undefined): boolean {
  if (!style) return false;
  return (
    hasVisibleBackground(style) ||
    hasBorder(style) ||
    style.boxShadow ||
    style.borderRadius !== '0' ||
    style.padding.some((side) => side > 0)
  );
}

/**
 * A box you can see: background, border, shadow or rounded corners. Unlike
 * `hasBoxStyle`, padding alone does not count: a padded link reads as text,
 * a link with a background reads as a button.
 */
export function hasVisibleBox(style: StyleVector | undefined): boolean {
  if (!style) return false;
  return hasVisibleBackground(style) || hasBorder(style) || style.boxShadow || style.borderRadius !== '0';
}

/**
 * Paint of the element's own: a background, a border on any side, or a
 * shadow. Unlike `hasVisibleBox`, rounded corners alone do not count: they
 * round a box that is not drawn. A border on one side (a row's divider)
 * does: it shows where the row is.
 */
export function hasPaint(style: StyleVector | undefined): boolean {
  if (!style) return false;
  return hasVisibleBackground(style) || hasBorder(style) || style.boxShadow;
}

/**
 * Paint that draws a box: a background, a shadow or a border all round.
 * Rounded corners alone paint nothing (inline code in Sphinx themes keeps the
 * radius of a background it does not have), and a border on some sides only
 * is an underline or a divider, not a box (`abbr` is dotted underneath).
 */
export function isPainted(style: StyleVector | undefined): boolean {
  if (!style) return false;
  return (
    hasVisibleBackground(style) ||
    style.boxShadow ||
    (style.borderStyle !== 'none' && style.borderWidth.every((width) => width > 0))
  );
}

export function hasVisibleBackground(style: StyleVector): boolean {
  // An unparseable colour is a real one we cannot read, not a transparent one, and coarseColour keeps it.
  return style.backgroundImage !== 'none' || coarseColour(style.backgroundColor) !== 'none';
}

export const hasBorder = (style: StyleVector): boolean =>
  style.borderStyle !== 'none' && style.borderWidth.some((width) => width > 0);

/**
 * A colour reduced to one hex digit per channel (`fff`, `33a`), with alpha in
 * tenths when translucent (`000/5`), or `none` when fully transparent. Strings
 * we cannot parse are kept whole (spaces as `_`), so they only ever equal themselves.
 */
export function coarseColour(css: string): string {
  let coarse = coarseColours.get(css);
  if (coarse === undefined) {
    // A page has a few hundred distinct colours at most; the bound only guards a long-lived worker.
    if (coarseColours.size >= COLOUR_CACHE_SIZE) coarseColours.clear();
    coarseColours.set(css, (coarse = computeCoarseColour(css)));
  }
  return coarse;
}

/** Parsing is most of a style signature's cost, and every instance of a component repeats the same colours. */
const coarseColours = new Map<string, string>();
const COLOUR_CACHE_SIZE = 4096;

function computeCoarseColour(css: string): string {
  const colour = parseColour(css);
  // Underscores, not spaces: style signatures separate their fields with spaces.
  if (!colour) return css.trim().replace(/\s+/g, '_');
  if (colour.a === 0) return 'none';
  const digit = (channel: number) => Math.round(channel * (COLOUR_LEVELS - 1)).toString(16);
  const rgb = `${digit(colour.r)}${digit(colour.g)}${digit(colour.b)}`;
  return colour.a < 1 ? `${rgb}/${Math.max(1, Math.round(colour.a * 10))}` : rgb;
}
