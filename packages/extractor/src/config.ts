/**
 * Every tunable of the extractor, in one place. Changing any of these can
 * change snapshots, so bump EXTRACTOR_VERSION with them.
 */

/**
 * Recorded in every snapshot's metadata. 0.2.0: the stability wait no longer
 * needs `load`, and counts only the page growing or shrinking as not quiet,
 * so busy pages are extracted sooner (the frozen corpus is still 0.1.0).
 * 0.3.0: keeps the `alt` and `title` text attributes (snapshot version 2).
 */
export const EXTRACTOR_VERSION = '0.3.0';

// --- Stabilise (plan §6.1) ---------------------------------------------------

/** No new resource-timing entries for this long counts as network-quiet. */
export const RESOURCE_QUIET_MS = 500;
/** The element count staying within its range this long counts as DOM-quiet (see PopulationTracker). */
export const MUTATION_QUIET_MS = 300;
/** Give up waiting for quiet after this long and extract anyway (meta.settled = false). */
export const STABILISE_TIMEOUT_MS = 5000;
/** How often the stability wait re-checks its conditions. */
export const STABILISE_POLL_MS = 50;

/** Deep scan: one viewport per step, this far apart. */
export const DEEP_SCAN_STEP_MS = 400;
/** Deep scan: at most this many viewports. */
export const DEEP_SCAN_MAX_SCREENS = 15;

// --- Limits --------------------------------------------------------------------

/** Elements examined before the scan stops and marks the snapshot truncated. */
export const MAX_ELEMENTS = 60_000;
/** In a run of structurally identical siblings, only this many are extracted; the rest are counted. */
export const MAX_RUN_LENGTH = 200;
/** Kept attribute values are cut to this length; data: URLs in href can be megabytes. */
export const MAX_ATTRIBUTE_LENGTH = 256;

// --- Time slicing -------------------------------------------------------------

/** Work for this long, then yield to the page, so no task approaches the 50 ms long-task mark. */
export const SLICE_BUDGET_MS = 12;

// --- Text ---------------------------------------------------------------------

/** Text up to this many characters is `short`; longer text is `long`. */
export const SHORT_TEXT_MAX_LENGTH = 60;

// --- Style quantisation (plan §6.1, style vector) -----------------------------

/** Padding and gap are rounded to multiples of this. */
export const SPACING_STEP_PX = 4;
/** Width within this fraction of the parent's content box counts as filling it. */
export const FILL_TOLERANCE = 0.02;
/** Width within this distance of a common fraction of the parent counts as `fraction` (gaps eat into it). */
export const FRACTION_TOLERANCE = 0.04;
export const COMMON_FRACTIONS = [
  1 / 2,
  1 / 3,
  2 / 3,
  1 / 4,
  3 / 4,
  1 / 5,
  2 / 5,
  3 / 5,
  4 / 5,
  1 / 6,
] as const;
