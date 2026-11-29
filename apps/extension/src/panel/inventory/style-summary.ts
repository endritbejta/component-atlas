/**
 * The engine's coarse style signature (`bg:fff fg:333 bd:box r:5-12 sh:1 fs:m fw:4 op:1`)
 * as labelled facts for the detail view.
 */
export interface StyleFact {
  label: string;
  value: string;
  /** A CSS colour to show as a swatch, for colour facts. */
  swatch?: string;
}

const LABELS: Record<string, string> = {
  bg: 'Background',
  fg: 'Text',
  bd: 'Border',
  r: 'Radius',
  sh: 'Shadow',
  fs: 'Font size',
  fw: 'Weight',
  op: 'Opacity',
};

const VALUE_COPY: Record<string, Record<string, string>> = {
  sh: { '0': 'none', '1': 'yes' },
  fw: { '4': 'regular', '7': 'bold' },
  op: { '1': 'opaque', dim: 'translucent' },
};

/** Coarse colours are 3 hex digits, with an optional alpha in tenths: `fff`, `000/5`. */
const COARSE_COLOUR = /^([0-9a-f]{3})(?:\/(\d+))?$/;

export function summariseStyle(signature: string): StyleFact[] {
  if (signature === 'unstyled') return [];
  return signature.split(' ').map((field) => {
    const separator = field.indexOf(':');
    const key = field.slice(0, separator);
    const value = field.slice(separator + 1);
    const fact: StyleFact = { label: LABELS[key] ?? key, value: VALUE_COPY[key]?.[value] ?? value };
    const colour = COARSE_COLOUR.exec(value);
    if (colour && (key === 'bg' || key === 'fg')) {
      const [, rgb = '000', alpha] = colour;
      fact.value = alpha ? `#${rgb} at ${Number(alpha) * 10}%` : `#${rgb}`;
      fact.swatch = alpha ? `color-mix(in srgb, #${rgb} ${Number(alpha) * 10}%, transparent)` : `#${rgb}`;
    }
    return fact;
  });
}
