import { RADIUS_BUCKETS } from '@component-atlas/schema';
import {
  COLOUR_DELTA_E_DIFFERENT,
  COLOUR_DELTA_E_SAME,
  COLOUR_LEVELS,
  FONT_SIZE_BUCKETS,
  SKIN_STYLE_FIELDS,
  STYLE_FIELD_WEIGHTS,
} from '../config';
import { UNSTYLED_SIGNATURE } from '../fingerprint/style-signature';
import { deltaE76, srgbToLab, type Lab } from '../normalise/colour';

/**
 * Similarity of two coarse style signatures (plan §6.5), field by field:
 * colours by perceptual distance, radius and font size by bucket distance,
 * the rest by equality. Signatures are parsed once per atom into a profile,
 * because an atom is compared with many others.
 */

interface ColourValue {
  readonly lab: Lab;
  readonly alpha: number;
}

interface StyleField {
  readonly value: string;
  /** Set for a coarse colour (`fff`, `000/5`); `none` and unparsed strings compare by equality. */
  readonly colour?: ColourValue;
}

/** A parsed signature; null for a node pass 2 did not style, whose style is unknown rather than plain. */
export type StyleProfile = ReadonlyMap<string, StyleField> | null;

const COLOUR_FIELDS: ReadonlySet<string> = new Set(['bg', 'fg']);

/** Ordered buckets, where neighbours are half alike. */
const ORDINAL_FIELDS: Readonly<Record<string, readonly string[]>> = {
  r: RADIUS_BUCKETS,
  fs: FONT_SIZE_BUCKETS.map(([label]) => label),
};

/** One hex digit per channel, as `coarseColour` writes it, with an optional alpha in tenths. */
const COARSE_COLOUR = /^([0-9a-f])([0-9a-f])([0-9a-f])(?:\/(\d+))?$/;

export function parseStyleSignature(signature: string): StyleProfile {
  if (signature === UNSTYLED_SIGNATURE) return null;
  const fields = new Map<string, StyleField>();
  for (const field of signature.split(' ')) {
    const separator = field.indexOf(':');
    if (separator < 0) continue;
    const key = field.slice(0, separator);
    const value = field.slice(separator + 1);
    const colour = COLOUR_FIELDS.has(key) ? parseCoarseColour(value) : undefined;
    fields.set(key, colour ? { value, colour } : { value });
  }
  return fields;
}

function parseCoarseColour(value: string): ColourValue | undefined {
  const match = COARSE_COLOUR.exec(value);
  if (!match) return undefined;
  const [, r = '0', g = '0', b = '0', tenths] = match;
  const level = (digit: string) => parseInt(digit, 16) / (COLOUR_LEVELS - 1);
  return {
    lab: srgbToLab({ r: level(r), g: level(g), b: level(b) }),
    alpha: tenths === undefined ? 1 : Number(tenths) / 10,
  };
}

/**
 * Weighted mean of the field similarities, in [0, 1]; null when either side
 * is unstyled, so the caller leaves style out instead of scoring it 0.
 */
export function styleSimilarity(first: StyleProfile, second: StyleProfile): number | null {
  if (first === null || second === null) return null;
  let total = 0;
  let weights = 0;
  for (const [key, weight] of Object.entries(STYLE_FIELD_WEIGHTS)) {
    weights += weight;
    const a = first.get(key);
    const b = second.get(key);
    if (a && b) total += weight * fieldSimilarity(key, a, b);
  }
  return weights === 0 ? null : total / weights;
}

function fieldSimilarity(key: string, a: StyleField, b: StyleField): number {
  if (a.value === b.value) return 1;
  if (a.colour && b.colour) return colourSimilarity(a.colour, b.colour);
  const order = ORDINAL_FIELDS[key];
  if (order) {
    const i = order.indexOf(a.value);
    const j = order.indexOf(b.value);
    return i < 0 || j < 0 ? 0 : Math.max(0, 1 - Math.abs(i - j) / 2);
  }
  return 0;
}

/** 1 up to ΔE 2, 0 from ΔE 25, linear between; scaled down by the difference in opacity. */
export function colourSimilarity(a: ColourValue, b: ColourValue): number {
  const distance = deltaE76(a.lab, b.lab);
  const span = COLOUR_DELTA_E_DIFFERENT - COLOUR_DELTA_E_SAME;
  const perceptual = Math.min(1, Math.max(0, (COLOUR_DELTA_E_DIFFERENT - distance) / span));
  return perceptual * (1 - Math.abs(a.alpha - b.alpha));
}

/**
 * True when two profiles agree on every field but the skin (SKIN_STYLE_FIELDS:
 * colours and opacity): a primary and a danger button, a muted calendar day.
 * Two unstyled profiles agree; a styled and an unstyled one do not.
 */
export function differsOnlyInSkin(first: StyleProfile, second: StyleProfile): boolean {
  if (first === null || second === null) return first === second;
  for (const key of new Set([...first.keys(), ...second.keys()])) {
    if (SKIN_STYLE_FIELDS.has(key)) continue;
    if (first.get(key)?.value !== second.get(key)?.value) return false;
  }
  return true;
}
