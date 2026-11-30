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
export const HISTORY_RETENTION = { maxScansPerPage: 20, maxTotalBytes: 100 * 1024 * 1024 } as const;

// --- Export ---------------------------------------------------------------------

/** Prefix of downloaded export files: `component-atlas-shop.example.com-shoes-20261129T101500Z.json`. */
export const EXPORT_FILE_PREFIX = 'component-atlas';
