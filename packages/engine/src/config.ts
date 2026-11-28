/**
 * Every tunable of the engine, in one place. `EngineSettings` holds the
 * thresholds the eval harness (task 4) sweeps; the constants below them are
 * the vocabulary and buckets the rules are written in. Changing any of these
 * can change analyses, so bump ENGINE_VERSION with them (goldens will show it).
 */
import { EngineError } from './errors';

/** Recorded in every analysis. */
export const ENGINE_VERSION = '0.1.0';

// --- Tunable thresholds (plan §6.2, §6.4, §6.5, §6.6) --------------------------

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
  /** Atoms with fewer instances are dropped, unless they are landmarks. */
  readonly minAtomInstances: number;
}

export const DEFAULT_SETTINGS: EngineSettings = {
  wrapperRectTolerancePx: 1,
  minCandidateArea: 64,
  maxCandidateSubtreeSize: 400,
  shapeHashDepth: 3,
  shingleDepth: 4,
  minAtomInstances: 2,
};

/** Defaults overlaid with `overrides`, checked: every setting is a non-negative integer. */
export function resolveSettings(overrides: Partial<EngineSettings> = {}): EngineSettings {
  const settings = { ...DEFAULT_SETTINGS, ...overrides };
  for (const [name, value] of Object.entries(settings)) {
    if (!Number.isInteger(value) || value < 0) {
      throw new EngineError(
        'invalid_settings',
        `Setting ${name} must be a non-negative integer, got ${String(value)}.`,
      );
    }
  }
  return settings;
}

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
