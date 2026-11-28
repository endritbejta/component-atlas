/** Name of the chrome.tabs.connect port the side panel opens to the scanner. */
export const SCAN_PORT_NAME = 'component-atlas/scan';

/** Built path of `entrypoints/scan.content.ts`, injected on demand (it is not in the manifest). */
export const SCANNER_SCRIPT_PATH = '/content-scripts/scan.js';

/** Elements counted between yields to the page's event loop, so big pages stay responsive. */
export const SCAN_CHUNK_SIZE = 2000;
