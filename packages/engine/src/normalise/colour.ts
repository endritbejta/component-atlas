/**
 * Computed colours, as Chrome serialises them, parsed to sRGB. Snapshots keep
 * colours exactly as computed, and modern CSS (Tailwind 4, shadcn) computes to
 * `lab()`, `oklab()` and `oklch()` rather than `rgb()`, so comparing strings
 * would call two identical greys different. Conversions follow CSS Color 4.
 */

export interface Rgba {
  /** sRGB channels, 0–1, clamped to the gamut. */
  readonly r: number;
  readonly g: number;
  readonly b: number;
  /** 0–1. */
  readonly a: number;
}

const FUNCTION = /^([a-z]+)\((.*)\)$/;

/** `rgb(…)`, `rgba(…)`, `lab(…)`, `oklab(…)`, `oklch(…)`, `color(srgb …)`; null for anything else. */
export function parseColour(css: string): Rgba | null {
  const trimmed = css.trim().toLowerCase();
  if (trimmed === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const match = FUNCTION.exec(trimmed);
  if (!match?.[1] || match[2] === undefined) return null;
  const [name, body] = [match[1], match[2]];
  const { channels, alpha } = splitChannels(body);

  switch (name) {
    case 'rgb':
    case 'rgba': {
      const [r, g, b] = channels.map((c) => channel(c, 255) / 255);
      return rgba(r, g, b, alpha);
    }
    case 'color': {
      // Only sRGB has the meaning we need without a gamut map; other spaces fall back to exact strings.
      if (channels[0] !== 'srgb') return null;
      const [r, g, b] = channels.slice(1).map((c) => channel(c, 1));
      return rgba(r, g, b, alpha);
    }
    case 'lab': {
      const [l, a, b] = channels.map((c) => channel(c, 100));
      return l === undefined || a === undefined || b === undefined
        ? null
        : withAlpha(labToSrgb(l, a, b), alpha);
    }
    case 'oklab': {
      const [l, a, b] = channels.map((c, i) => channel(c, i === 0 ? 1 : 0.4));
      return l === undefined || a === undefined || b === undefined
        ? null
        : withAlpha(oklabToSrgb(l, a, b), alpha);
    }
    case 'oklch': {
      const [l, c, h] = channels.map((ch, i) => channel(ch, i === 0 ? 1 : i === 1 ? 0.4 : 1));
      if (l === undefined || c === undefined || h === undefined) return null;
      const rad = (h * Math.PI) / 180;
      return withAlpha(oklabToSrgb(l, c * Math.cos(rad), c * Math.sin(rad)), alpha);
    }
    default:
      return null;
  }
}

/** Channels separated by spaces or commas, with an optional `/ alpha` (modern) or fourth value (legacy). */
function splitChannels(body: string): { channels: string[]; alpha: number } {
  const [main = '', slashAlpha] = body.split('/');
  const channels = main.split(/[\s,]+/).filter(Boolean);
  // `rgba(0, 0, 0, 0.5)`; `color(srgb 1 0 0)` also has four tokens, but its first is the colour space.
  const legacyAlpha = channels.length === 4 && !/^[a-z]/.test(channels[0] ?? '') ? channels.pop() : undefined;
  const rawAlpha = slashAlpha?.trim() ?? legacyAlpha;
  return { channels, alpha: rawAlpha === undefined ? 1 : clamp01(channel(rawAlpha, 1)) };
}

/** A number, a percentage of `percentOf`, or `none` (CSS Color 4's missing component, read as 0). */
function channel(raw: string, percentOf: number): number {
  if (raw === 'none') return 0;
  if (raw.endsWith('%')) return (parseFloat(raw) / 100) * percentOf;
  return parseFloat(raw);
}

const clamp01 = (n: number): number => (Number.isNaN(n) ? 0 : Math.min(1, Math.max(0, n)));

/** Channels already scaled to 0–1. */
function rgba(r: number | undefined, g: number | undefined, b: number | undefined, a: number): Rgba | null {
  if (r === undefined || g === undefined || b === undefined) return null;
  return { r: clamp01(r), g: clamp01(g), b: clamp01(b), a };
}

const withAlpha = (c: Omit<Rgba, 'a'>, a: number): Rgba => ({ ...c, a });

const gamma = (linear: number): number =>
  clamp01(linear <= 0.0031308 ? 12.92 * linear : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055);

/** CIE Lab (D50) → XYZ (D50) → Bradford to D65 → linear sRGB → sRGB. */
function labToSrgb(l: number, a: number, b: number): Omit<Rgba, 'a'> {
  const kappa = 24389 / 27;
  const epsilon = 216 / 24389;
  const fy = (l + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const inverse = (f: number) => (f ** 3 > epsilon ? f ** 3 : (116 * f - 16) / kappa);
  const x50 = 0.96422 * inverse(fx);
  const y50 = l > kappa * epsilon ? fy ** 3 : l / kappa;
  const z50 = 0.82521 * inverse(fz);

  const x = 0.9554734527042182 * x50 - 0.023098536874261423 * y50 + 0.0632593086610217 * z50;
  const y = -0.028369706963208136 * x50 + 1.0099954580058226 * y50 + 0.021041398966943008 * z50;
  const z = 0.012314001688319899 * x50 - 0.020507696433477912 * y50 + 1.3303659366080753 * z50;

  return {
    r: gamma(3.2409699419045226 * x - 1.537383177570094 * y - 0.4986107602930034 * z),
    g: gamma(-0.9692436362808796 * x + 1.8759675015077202 * y + 0.04155505740717559 * z),
    b: gamma(0.05563007969699366 * x - 0.20397695888897652 * y + 1.0569715142428786 * z),
  };
}

/** OKLab → LMS → linear sRGB → sRGB (Björn Ottosson's matrices). */
function oklabToSrgb(l: number, a: number, b: number): Omit<Rgba, 'a'> {
  const lms = [
    (l + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    (l - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    (l - 0.0894841775 * a - 1.291485548 * b) ** 3,
  ] as const;
  const [L, M, S] = lms;
  return {
    r: gamma(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S),
    g: gamma(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S),
    b: gamma(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S),
  };
}

/** CIE Lab (D65), for perceptual distances. */
export interface Lab {
  readonly l: number;
  readonly a: number;
  readonly b: number;
}

const linear = (channel: number): number =>
  channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);

/** sRGB → linear sRGB → XYZ (D65) → CIE Lab (D65). Alpha is ignored. */
export function srgbToLab({ r, g, b }: Omit<Rgba, 'a'>): Lab {
  const [lr, lg, lb] = [linear(r), linear(g), linear(b)];
  const x = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047;
  const y = 0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb;
  const z = (0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / 1.08883;
  const epsilon = 216 / 24389;
  const kappa = 24389 / 27;
  const f = (t: number) => (t > epsilon ? Math.cbrt(t) : (kappa * t + 16) / 116);
  const [fx, fy, fz] = [f(x), f(y), f(z)];
  return { l: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

/** CIE76 colour difference: Euclidean distance in Lab. About 2.3 is a just-noticeable difference. */
export function deltaE76(first: Lab, second: Lab): number {
  return Math.hypot(first.l - second.l, first.a - second.a, first.b - second.b);
}
