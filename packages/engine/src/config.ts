/**
 * Every tunable of the engine, in one place. `EngineSettings` holds the
 * thresholds the eval harness (task 4) sweeps; the constants below them are
 * the vocabulary and buckets the rules are written in. Changing any of these
 * can change analyses, so bump ENGINE_VERSION with them (goldens will show it).
 */
import { EngineError } from './errors';

/** Recorded in every analysis. 0.2: components (approximate clustering, parts, confidence). */
export const ENGINE_VERSION = '0.2.0';

// --- Tunable thresholds (plan §6.2, §6.4–6.8) -----------------------------------

export interface EngineSettings {
  /** A single-child wrapper collapses into its child when their rects match within this many px. */
  readonly wrapperRectTolerancePx: number;
  /** Candidates cover at least this many px² (an 8 × 8 icon). */
  readonly minCandidateArea: number;
  /** Candidates have at most this many elements in their subtree, unless they are landmarks. */
  readonly maxCandidateSubtreeSize: number;
  /** Levels below the root that the shape hash (and structure descriptor) sees. */
  readonly shapeHashDepth: number;
  /** Levels below the root that path shingles reach. */
  readonly shingleDepth: number;
  /** Components with fewer instances are dropped, unless they are landmarks. */
  readonly minComponentInstances: number;
  /** Weight of path-shingle Jaccard in atom similarity. Weights are relative: they need not sum to 1. */
  readonly structureWeight: number;
  /** Weight of the coarse style signature's similarity. */
  readonly styleWeight: number;
  /** Weight of class-token Jaccard; left out of the sum for a pair where either side has no tokens. */
  readonly classWeight: number;
  /** Atom pairs less similar than this are not linked at all: average linkage counts them as 0. */
  readonly edgeThreshold: number;
  /** Average linkage merges two clusters while their average similarity is at least this. 1 keeps exact atoms. */
  readonly mergeThreshold: number;
  /**
   * A component folds into another as a part when at least this share of its
   * instances sit inside the other's instances, one per parent instance.
   */
  readonly partContainment: number;
}

export const DEFAULT_SETTINGS: EngineSettings = {
  wrapperRectTolerancePx: 1,
  minCandidateArea: 64,
  maxCandidateSubtreeSize: 400,
  shapeHashDepth: 3,
  shingleDepth: 4,
  minComponentInstances: 2,
  structureWeight: 0.45,
  styleWeight: 0.3,
  classWeight: 0.15,
  edgeThreshold: 0.65,
  // The plan's Balanced preset merges at 0.75. On the eval's tuning pages that pulls unlabelled
  // look-alikes (plain links into buttons) into components: macro F1 0.601 at 0.75, 0.615 at 0.85.
  mergeThreshold: 0.85,
  // "Nearly always": macro F1 0.615 at 0.8 against 0.608 at 0.9 on the tuning pages.
  partContainment: 0.8,
};

/** How a setting is checked: a count is a non-negative integer, a weight a non-negative number, a ratio in [0, 1]. */
type SettingKind = 'count' | 'weight' | 'ratio';

const SETTING_KINDS: Readonly<Record<keyof EngineSettings, SettingKind>> = {
  wrapperRectTolerancePx: 'count',
  minCandidateArea: 'count',
  maxCandidateSubtreeSize: 'count',
  shapeHashDepth: 'count',
  shingleDepth: 'count',
  minComponentInstances: 'count',
  structureWeight: 'weight',
  styleWeight: 'weight',
  classWeight: 'weight',
  edgeThreshold: 'ratio',
  mergeThreshold: 'ratio',
  partContainment: 'ratio',
};

const SETTING_CHECKS: Readonly<Record<SettingKind, { test: (value: number) => boolean; expected: string }>> =
  {
    count: { test: (v) => Number.isInteger(v) && v >= 0, expected: 'a non-negative integer' },
    weight: { test: (v) => Number.isFinite(v) && v >= 0, expected: 'a non-negative number' },
    ratio: { test: (v) => Number.isFinite(v) && v >= 0 && v <= 1, expected: 'a number from 0 to 1' },
  };

/**
 * Defaults overlaid with `overrides`, each checked against its kind. The
 * structure and style weights must not both be 0: every pair needs a signal.
 */
export function resolveSettings(overrides: Partial<EngineSettings> = {}): EngineSettings {
  const settings = { ...DEFAULT_SETTINGS, ...overrides };
  for (const [name, kind] of Object.entries(SETTING_KINDS) as [keyof EngineSettings, SettingKind][]) {
    const value = settings[name];
    const check = SETTING_CHECKS[kind];
    if (!check.test(value)) {
      throw new EngineError(
        'invalid_settings',
        `Setting ${name} must be ${check.expected}, got ${String(value)}.`,
      );
    }
  }
  if (settings.structureWeight + settings.styleWeight === 0) {
    throw new EngineError('invalid_settings', 'structureWeight and styleWeight cannot both be 0.');
  }
  return settings;
}

// --- Blocking (plan §6.6) -------------------------------------------------------

/**
 * MinHash over path shingles, then LSH: 16 bands of 4 rows put a pair in a
 * shared bucket with probability 1 − (1 − J⁴)¹⁶, about 0.65 at Jaccard 0.5
 * and 0.99 at 0.7, so pairs that could reach the edge threshold are kept and
 * unrelated ones are never scored. Fixed seeds keep the output deterministic.
 */
export const MINHASH_BANDS = 16;
export const MINHASH_ROWS = 4;
export const MINHASH_SEED = 0x2545f491;

// --- Structural similarity (plan §6.5) ------------------------------------------

/**
 * Added to the union in path-shingle Jaccard. Small atoms (a link with one
 * span) share all of their one or two paths with every look-alike, and plain
 * Jaccard scored that as certainty; with 1, one shared path of one scores 0.5
 * and ten of ten 0.91. Tuned on the eval's tuning pages: +0.01 macro F1.
 */
export const PATH_JACCARD_PRIOR = 1;

// --- Style similarity (plan §6.5) -----------------------------------------------

/**
 * Weights of the coarse style signature's fields, from the plan's style
 * weights restricted to what the signature keeps (layout and padding are not
 * in it); relative, like the setting weights.
 */
export const STYLE_FIELD_WEIGHTS: Readonly<Record<string, number>> = {
  bg: 0.15,
  bd: 0.075,
  r: 0.075,
  fs: 0.1,
  fw: 0.05,
  fg: 0.1,
  sh: 0.05,
  op: 0.1,
};

/** CIE76 ΔE at or below which two colours count as equal, and at or above which as unrelated. */
export const COLOUR_DELTA_E_SAME = 2;
export const COLOUR_DELTA_E_DIFFERENT = 25;

// --- Confidence (plan §6.8) -------------------------------------------------------

/** Weights of the confidence inputs. `semantic` waits for naming rules; see confidence.ts. */
export const CONFIDENCE_WEIGHTS = {
  cohesion: 0.35,
  support: 0.2,
  separation: 0.2,
  semantic: 0.15,
  consistency: 0.1,
} as const;

/** Lower bounds of the High and Medium bands. */
export const CONFIDENCE_HIGH = 0.8;
export const CONFIDENCE_MEDIUM = 0.6;

// --- Structure descriptor -------------------------------------------------------

/** Children listed per node in a descriptor before the rest are summarised as `…`. */
export const DESCRIPTOR_MAX_CHILDREN = 6;

// --- Coarse style signature (plan §6.6, §6.7) -----------------------------------

/**
 * Font-size buckets, upper bounds exclusive, in px. Wide enough that 15 px and
 * 15.5 px agree; a 14 px button and an 18 px one are still different atoms.
 */
export const FONT_SIZE_BUCKETS: readonly (readonly [label: string, below: number])[] = [
  ['xs', 12],
  ['s', 14],
  ['m', 16],
  ['l', 20],
  ['xl', 28],
  ['xxl', Infinity],
];

/** Font weights from this up read as bold. */
export const BOLD_WEIGHT = 600;

/** Colour channels are rounded to 16 levels (one hex digit), so near-identical shades agree. */
export const COLOUR_LEVELS = 16;

// --- Generated-hash detector (plan §6.2), tuned on fixtures/pages ---------------

/** Class segments shorter than this are never read as generated hashes. */
export const HASH_MIN_LENGTH = 5;

/**
 * Segments, and camel-case pieces, that trip the detector but are real words:
 * codec and encoding names, and the vowelless abbreviations developers write
 * in class names (`btnLarge`, `srcSet`, `imgWrap`).
 */
export const HASH_ALLOWLIST: ReadonlySet<string> = new Set([
  'base64',
  'utf8',
  'h264',
  'oauth2',
  'btn',
  'src',
  'img',
  'txt',
  'msg',
  'pkg',
  'cfg',
  'ctx',
  'cls',
  'svg',
  'nth',
  'css',
  'xml',
  'html',
  'xhtml',
  'url',
  'rgb',
  'tmpl',
]);

// --- Class vocabulary ------------------------------------------------------------

/** Bare state classes: a variant signal, like a BEM modifier, not a component token. */
export const STATE_CLASSES: ReadonlySet<string> = new Set([
  'active',
  'current',
  'disabled',
  'selected',
  'open',
  'opened',
  'closed',
  'expanded',
  'collapsed',
  'checked',
  'focus',
  'focused',
  'hover',
  'visible',
  'hidden',
  'show',
  'in',
]);
