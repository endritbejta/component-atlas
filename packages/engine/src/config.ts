/**
 * Every tunable of the engine, in one place. `EngineSettings` holds the
 * thresholds the eval harness (task 4) sweeps; the constants below them are
 * the vocabulary and buckets the rules are written in. Changing any of these
 * can change analyses, so bump ENGINE_VERSION with them (goldens will show it).
 */
import { EngineError } from './errors';

/**
 * Recorded in every analysis. 0.2: components (approximate clustering, parts,
 * confidence). 0.3: names, categories and variants; frames, atomic kinds and
 * declared variants in clustering. 0.4: text-flow, slot, face and media
 * candidate rules; optional-part variants; namespaces, logos and
 * evidence-based collision qualifiers in naming. 0.5: names from the text
 * instances agree on (control labels, landmark labels) and text collision
 * qualifiers. 0.6: confidence that predicts a real component (`standalone`,
 * collision-aware `semantic`), nested landmarks as parts, the main content
 * area left out, and `minConfidence`. 0.7: small controls the author names
 * (`declared-kind.ts`), chips whose text sits in a label, icon boxes where a
 * pointer starts; a node's parts counted without the words of its text; and
 * arrangement (flow and media placement) in similarity. 0.8: a line of
 * words styled span by span is text; an icon set in a tile, and a picture
 * drawn as a CSS background, are media; a status dot its author names an
 * indicator is no decoration; navigations named by where they sit when
 * their label only ranks them; stat cards; boxed links around a heading
 * named as cards. 0.9: the tightest box (`candidates/tightest-box.ts`): an
 * unpainted wrapper around one link, button or painted box reports the
 * child; indicator dots beside words and controls drawn in CSS are no
 * decoration; a unit its author declares is named by the declared noun.
 * 0.10: High needs a strong name of its own (`CONFIDENCE_HIGH_MIN_SEMANTIC`);
 * header cells, computer text set in a line and unpainted blocks of type
 * are no candidates; a class naming a generic landmark's kind names it;
 * per-instance test ids name by their common words; a run of CSS dots is a
 * dot indicator, not a rating.
 * 0.11: atoms with the same elements below the root, a shared class and
 * only the skin apart are declared variants whatever their shape hash; a
 * heading's permalink is its text; what is inside an editable text box (a
 * code editor's lines) is text.
 * 0.12: sibling looks (one root, the same class names, one container, the
 * same arrangement) are declared variants whatever their structure and
 * skin, and any such pair joins its two clusters.
 * 0.13: a link in a run of links (`new | past | comments`) is a
 * candidate, not a word; a link and a button drawn as controls with the
 * same class names are one control; class names in PascalCase keep their
 * word breaks (`MuiListItem` → `mui-list-item`, so `Mui` is a namespace);
 * a button whose class names another kind of component is named by the
 * class, not its role; a token's scaffolding words break naming ties.
 */
export const ENGINE_VERSION = '0.13.0';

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
  /**
   * Weight of arrangement agreement (`fingerprint/arrangement.ts`): flow
   * direction and media placement; left out for a pair where neither shows any.
   */
  readonly arrangementWeight: number;
  /**
   * Floor on the similarity of declared variants: atoms of the same shape
   * whose roots share a class token. 0 turns the rule off.
   */
  readonly declaredVariantSimilarity: number;
  /** Atom pairs less similar than this are not linked at all: average linkage counts them as 0. */
  readonly edgeThreshold: number;
  /** Average linkage merges two clusters while their average similarity is at least this. 1 keeps exact atoms. */
  readonly mergeThreshold: number;
  /**
   * A component folds into another as a part when at least this share of its
   * instances sit inside the other's instances, one per parent instance.
   */
  readonly partContainment: number;
  /**
   * Share of a component's instances that must show the same label (a
   * control's accessible name, a landmark's label) for that label to name
   * it. Lower lets one instance's content become the name; 1 needs all.
   */
  readonly textNameConsensus: number;
  /**
   * Components scored below this confidence are left out of the inventory;
   * 0 keeps every one. A cut trades recall for precision (docs/mvp-checklist.md
   * item 2 has the curve).
   */
  readonly minConfidence: number;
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
  // Task 18, on the tuning pages: 0 → 0.15 → 0.3 → 0.45 gives macro P 0.820 → 0.827 → 0.827 → 0.830
  // and F1 0.786 → 0.790 → 0.791 → 0.792. 0.3 is the plan's style weight, chosen before the held-out
  // look: where things sit counts as much as how they are painted, and less than which parts there are.
  arrangementWeight: 0.3,
  declaredVariantSimilarity: 0.9,
  edgeThreshold: 0.65,
  // The plan's Balanced preset merges at 0.75. On the eval's tuning pages that pulls unlabelled
  // look-alikes (plain links into buttons) into components: macro F1 0.601 at 0.75, 0.615 at 0.85.
  // Task 18 found 0.8 better on the tuning pages (F1 0.791 → 0.797) but worse on the held-out set
  // (−0.012, shop-scrapeme-woo −0.029, first look), so it stays.
  mergeThreshold: 0.85,
  // "Nearly always": macro F1 0.615 at 0.8 against 0.608 at 0.9 on the tuning pages.
  partContainment: 0.8,
  // Four of five: a "Learn more" link set with one "Learn more about pricing" still agrees.
  textNameConsensus: 0.8,
  // The Medium band's floor (CONFIDENCE_MEDIUM): Low means "not a component". On draft labels 1
  // of the 24 pages' 121 Low components matched a labelled one, and leaving them out raised
  // precision on all three splits (task 16: tuning 0.766 → 0.796, held-out 0.682 → 0.723,
  // fresh held-out 0.621 → 0.660) with recall at 0.70 or more.
  minConfidence: 0.6,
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
  arrangementWeight: 'weight',
  declaredVariantSimilarity: 'ratio',
  edgeThreshold: 'ratio',
  mergeThreshold: 'ratio',
  partContainment: 'ratio',
  textNameConsensus: 'ratio',
  minConfidence: 'ratio',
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

/** Declared-variant buckets (one shape, one class token) larger than this are skipped as too generic. */
export const DECLARED_VARIANT_MAX_ATOMS = 32;

/**
 * Paths below the root the smaller of two atoms must have for "one structure
 * contains the other" to read as optional parts: an empty card shell is
 * contained in every card and says nothing.
 */
export const OPTIONAL_PARTS_MIN_PATHS = 3;

// --- Arrangement (plan §6.10) ----------------------------------------------------

/** Boxes this close, in px, count as touching when telling a row from a column. */
export const ARRANGEMENT_TOLERANCE_PX = 2;
/** An image smaller than this share of the box (an icon, an avatar in a byline) does not place the media. */
export const MEDIA_MIN_AREA_SHARE = 0.1;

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

/**
 * Style-signature fields a declared variant may change (plan §6.7: primary
 * versus secondary by background, disabled by opacity). Radius, border kind,
 * shadow, font size and weight are left fixed: atoms differing there are
 * sizes or different components, and similarity proper decides those.
 */
export const SKIN_STYLE_FIELDS: ReadonlySet<string> = new Set(['bg', 'fg', 'op']);

/** CIE76 ΔE at or below which two colours count as equal, and at or above which as unrelated. */
export const COLOUR_DELTA_E_SAME = 2;
export const COLOUR_DELTA_E_DIFFERENT = 25;

// --- Confidence (plan §6.8) -------------------------------------------------------

/**
 * Weights of the confidence inputs (plan §6.8); they sum to 1. The plan's
 * starting priors gave cohesion 0.35, but clusters merge only above
 * `mergeThreshold`, so nearly every component's cohesion is 0.95–1 and it
 * cannot tell a real component from noise. Task 16 moved that weight to
 * `standalone`, the share of instances that are not a lone piece of another
 * component: on the tuning pages, 2 of the 64 components with standalone
 * below 0.5 match a labelled component, against 135 of 343 at 1.
 */
export const CONFIDENCE_WEIGHTS = {
  cohesion: 0.1,
  support: 0.2,
  separation: 0.2,
  semantic: 0.15,
  consistency: 0.1,
  standalone: 0.25,
} as const;

/** Lower bounds of the High and Medium bands. */
export const CONFIDENCE_HIGH = 0.8;
export const CONFIDENCE_MEDIUM = 0.6;

/**
 * The least `semantic` input a High component needs, besides its score: a
 * name from a strong rule that no other component also earned. High is the
 * band the panel shows first and plan §10 judges by its names; a component
 * named by a guess (a weak rule: its landmark, any class), by the tag alone,
 * or only told apart by a qualifier is one the engine cannot yet say what it
 * is, however well it repeats. On the tuning pages (engine 0.9.0) the 31
 * High components below this held 5 names a reviewer accepted and 22 they
 * did not. It bands, and never cuts: such a component stays in the
 * inventory as Medium.
 */
export const CONFIDENCE_HIGH_MIN_SEMANTIC = 1;

// --- Text flow (docs/labelling.md: typography) ------------------------------------

/**
 * Characters of text around an inline element that make its line a
 * sentence: inline code or a painted keyword inside one is typography,
 * while a painted count beside a short label ("Inbox 3") is a badge. Also
 * the length that makes a paragraph prose.
 */
export const PROSE_MIN_TEXT_LENGTH = 32;

/**
 * A run of links (`text-flow.ts`, `isInLinkRun`): at least this many links
 * on one line, with at most LINK_SEPARATOR_MAX_LENGTH characters of other
 * text per gap between them: ` | `, ` · `, `, `, never a word (` and `).
 * Two are not a run: a headline and its source in brackets
 * (`Title (example.com)`) is one line of type.
 */
export const LINK_RUN_MIN_LINKS = 3;
export const LINK_SEPARATOR_MAX_LENGTH = 3;

// --- Atomic units (plan §6.7) ------------------------------------------------------

/** A badge is at most this tall (a pill beside a title, a counter on an icon)... */
export const BADGE_MAX_HEIGHT_PX = 32;
/** ...and shows at most this much text: a status word or a count, not a sentence. */
export const BADGE_MAX_TEXT_LENGTH = 16;
/** A graphic at most this wide and tall is an icon; a bigger one is an image (a product photo). */
export const ICON_MAX_PX = 48;
/**
 * An indicator dot (a status dot, an unread marker) is at most this wide and
 * tall: a dot, not a swatch or an avatar. Status dots are 6–12 px in the
 * design systems on the tuning pages.
 */
export const DOT_MAX_PX = 16;
/**
 * A control drawn in CSS is at least this wide and tall: a box a finger or
 * pointer can hit (a 16 px checkbox, a toggle). A thinner empty box where
 * the pointer starts is a mark: a bar of a clickable chart, a divider.
 */
export const DRAWN_CONTROL_MIN_PX = 12;
/** Icons in a row, with no text, that read as a rating: three stars or more. */
export const RATING_MIN_ICONS = 3;

/**
 * Tags that declare "this is one unit" whatever their styling: inside a
 * generic element that holds nothing else (a grid cell `li`), they, not the
 * cell, are the component (custom elements count too; see components/nesting.ts).
 */
export const UNIT_TAGS: ReadonlySet<string> = new Set(['article', 'figure']);

// --- Naming (plan §6.9) -----------------------------------------------------------

/** Distance from a page edge, in px, that still counts as at that edge. */
export const GEOMETRY_EDGE_PX = 80;
/** A header or footer spans at least this share of the document width. */
export const GEOMETRY_FULL_WIDTH_SHARE = 0.9;
/** A sidebar is at most this share of the document width... */
export const GEOMETRY_SIDEBAR_MAX_WIDTH_SHARE = 0.3;
/** ...and at least this share of the viewport height. */
export const GEOMETRY_SIDEBAR_MIN_HEIGHT_SHARE = 0.6;
/** A product card shows at most this many prices (a price and a struck-through old one). */
export const PRODUCT_CARD_MAX_PRICES = 2;
/**
 * A figure is a number set at least this large: the value a stat card or KPI
 * tile exists to show, in display type, not a count in running text.
 */
export const FIGURE_MIN_FONT_PX = 24;
/** A chip is pill-round and at most this tall. */
export const CHIP_MAX_HEIGHT_PX = 40;
/**
 * A class prefix is a design-system namespace (`va-`, `hds-`) when it starts
 * at least this many distinct tokens on the page and is at most
 * NAMESPACE_MAX_LENGTH letters: a library's prefix is an abbreviation typed
 * on every class it ships, while a section's words (`testimonial-card`,
 * `testimonial-quote`) are long and start a handful.
 */
export const NAMESPACE_MIN_TOKENS = 8;
export const NAMESPACE_MAX_LENGTH = 4;
/** Two same-named components this many times apart in area are told apart as Large and Small. */
export const COLLISION_SIZE_RATIO = 2;
/** A graphic this many times wider than tall, with no text beside it, is a wordmark: a logo. */
export const LOGO_MIN_ASPECT = 2;
/**
 * A control's label names it only when at least this many instances show it:
 * one instance cannot tell a label from its own content.
 */
export const TEXT_NAME_MIN_INSTANCES = 2;
/** A label of more words (stop words aside) is a sentence, content rather than a name. */
export const TEXT_NAME_MAX_WORDS = 3;

// --- Variants (plan §6.7) ---------------------------------------------------------

/** Differences a variant label lists: `+ icon, red`, never a sentence. */
export const VARIANT_MAX_DIFFERENCES = 2;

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
