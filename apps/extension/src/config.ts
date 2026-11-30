/**
 * Every tunable and fixed name of the extension, in one place.
 */

// --- Page connection ------------------------------------------------------------

/** Name of the chrome.tabs.connect port the side panel opens to the page script. */
export const PAGE_PORT_NAME = 'component-atlas/page';

/** Built path of `entrypoints/page.content.ts`, injected on demand (it is not in the manifest). */
export const PAGE_SCRIPT_PATH = '/content-scripts/page.js';

// --- Overlay (content script) -----------------------------------------------------

/** Tag of the one element the extension adds to a page. An unregistered custom-element name, so no page code reacts to it. */
export const OVERLAY_HOST_TAG = 'component-atlas-overlay';

/** The highest z-index there is: the overlay draws over everything but the browser's top layer. */
export const OVERLAY_Z_INDEX = 2147483647;

/** A number badge is this tall; a box closer than this to its layer's top gets its badge inside. */
export const BADGE_HEIGHT_PX = 14;

/** How long an instance pulses after being scrolled to. Matches the animation in overlay-styles.ts. */
export const PULSE_DURATION_MS = 1800;

/** scrollTo waits for the scroll to end (`scrollend`) at most this long before pulsing. */
export const SCROLL_SETTLE_TIMEOUT_MS = 1000;

/**
 * Name of the User Timing measure each overlay re-measuring pass records: it
 * shows in DevTools' Performance panel, and the E2E tests read the latest one.
 */
export const OVERLAY_MEASURE_ENTRY = 'component-atlas:overlay-measure';

/**
 * Prefix of the User Timing measures each scan records in the panel
 * (`scan-timeline.ts`): `component-atlas:scan` end to end, and one per stage
 * (`:collect`, `:analyse`, `:render`). The benchmark reads them.
 */
export const SCAN_MEASURE_PREFIX = 'component-atlas:scan';

// --- Page changes ---------------------------------------------------------------

/** A burst of DOM mutations is reported to the panel once it has been quiet this long. */
export const PAGE_CHANGE_REPORT_MS = 500;

/** The panel suggests a rescan once at least this share of the scanned nodes has changed. */
export const PAGE_CHANGED_NOTICE_RATIO = 0.05;

// --- Side panel -----------------------------------------------------------------

/** Height of one inventory row; the virtualised list needs it up front. */
export const INVENTORY_ROW_HEIGHT_PX = 26;

/** Rows rendered beyond the visible ones, so fast scrolling shows no blank rows. */
export const INVENTORY_OVERSCAN_ROWS = 12;

// --- Local history (IndexedDB) ------------------------------------------------------

/** The IndexedDB database on the extension's origin; its schema is `MIGRATIONS` in packages/storage. */
export const HISTORY_DATABASE_NAME = 'component-atlas';

/**
 * Scans kept per page (the plan's FR-10 asks for 20), and the size all of
 * them may take together, oldest first out. On the 20-page corpus an analysis
 * is 56 KB (median) to 186 KB (docs-python, 7,023 elements), so the cap holds
 * some 500 to 1,800 scans and stays far under the quota Chrome gives an
 * extension without `unlimitedStorage`.
 */
export const HISTORY_RETENTION = {
  maxScansPerPage: 20,
  maxTotalBytes: 100 * 1024 * 1024,
  // At THUMBNAIL_ENCODING's size a thumbnail is about 3 to 15 KB, so this holds
  // a few hundred: every variant of a large page. Beyond it, they are shown but not saved.
  maxThumbnailBytesPerScan: 2 * 1024 * 1024,
} as const;

// --- Thumbnails -------------------------------------------------------------------

/**
 * How the panel encodes a thumbnail: WebP, at most this many pixels on its
 * longer side (enough for the detail view at 2x; the row scales it down).
 */
export const THUMBNAIL_ENCODING = { mime: 'image/webp', maxDimensionPx: 320, quality: 0.8 } as const;

/**
 * The visible tab is captured as JPEG: the browser encodes it faster than PNG
 * and the data URL is a fraction of the size, and every thumbnail is
 * re-encoded lossily anyway.
 */
export const TAB_CAPTURE_FORMAT = { format: 'jpeg', quality: 92 } as const;

/**
 * Which instance stands for a component or variant (see `representative.ts`):
 * one at least this many CSS px on each side, among its first instances only,
 * so a frame measures a bounded number of elements however long a list is.
 */
export const THUMBNAIL_SELECTION = { minSidePx: 8, candidatesPerVariant: 12 } as const;

/**
 * Chrome allows `MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND` (2) captures a
 * second per extension. The scheduler keeps to it, and retries a capture the
 * browser still refuses for the rate this many times before giving up.
 */
export const CAPTURE_RATE = { maxCalls: 2, perMs: 1000, maxRetries: 3 } as const;

/** A thumbnail pass runs once scrolling or resizing has been quiet this long. */
export const LAZY_CAPTURE_QUIET_MS = 400;

/** The page shows its overlay again on its own if the panel has not ended a capture by then. */
export const OVERLAY_HIDE_LEASE_MS = 3000;

/**
 * If a hidden overlay's frame has not been painted by then (a background tab
 * paints nothing), the capture goes ahead: a hidden tab cannot be captured anyway.
 */
export const PAINT_WAIT_TIMEOUT_MS = 200;

/**
 * "Capture all" scrolls to at most this many places, putting each target
 * this far down the viewport: below a typical sticky header, with room to
 * show the whole of it.
 */
export const CAPTURE_ALL = { maxStops: 60, targetTopRatio: 0.25 } as const;

// --- Export ---------------------------------------------------------------------

/** Prefix of downloaded export files: `component-atlas-shop.example.com-shoes-20261129T101500Z.json`. */
export const EXPORT_FILE_PREFIX = 'component-atlas';
