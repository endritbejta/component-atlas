/**
 * Coarse colours (`07f`, `d34`, `000/5`, as `coarseColour` writes them) as
 * one plain word for variant labels: `blue`, `red`, `grey`. Labels read
 * "red" rather than "bg #d34" because that is how people name a button
 * variant; the exact value stays in the style signature.
 */

const COARSE = /^([0-9a-f])([0-9a-f])([0-9a-f])(?:\/(\d+))?$/;

/** Hue upper bounds in degrees, exclusive; red wraps around 0. */
const HUES: readonly (readonly [name: string, below: number])[] = [
  ['red', 15],
  ['orange', 45],
  ['yellow', 70],
  ['green', 160],
  ['teal', 195],
  ['blue', 255],
  ['purple', 290],
  ['pink', 345],
  ['red', 361],
];

export function colourName(coarse: string): string {
  if (coarse === 'none') return 'transparent';
  if (coarse === 'url') return 'image';
  if (coarse === 'gradient') return 'gradient';
  const match = COARSE.exec(coarse);
  if (!match) return 'custom';
  const [, r = '0', g = '0', b = '0', tenths] = match;
  if (tenths !== undefined && Number(tenths) <= 3) return 'translucent';
  const [red, green, blue] = [r, g, b].map((digit) => parseInt(digit, 16) / 15) as [number, number, number];
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const chroma = max - min;
  if (chroma < 0.15) return lightness > 0.9 ? 'white' : lightness < 0.15 ? 'black' : 'grey';
  return HUES.find(([, below]) => hue(red, green, blue, max, chroma) < below)?.[0] ?? 'red';
}

function hue(r: number, g: number, b: number, max: number, chroma: number): number {
  const sector =
    max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  return sector * 60;
}
