import { createPageHost } from '@component-atlas/extractor';
import { handleOperation } from '@component-atlas/messaging';
import { scanOperation } from '@component-atlas/schema';
import { SCAN_PORT_NAME } from '../config';
import { createScanHandler } from '../content/scan-page';
import { chromePortTransport } from '../messaging/chrome-port-transport';

// Each scan re-injects this file into the same isolated world; this flag keeps
// it to one onConnect listener per page.
const INSTALLED_FLAG = Symbol.for('component-atlas.scanner-installed');

/**
 * An extension can see closed shadow roots too, which pages and Playwright
 * cannot. The API only takes HTML elements; others fall back to the open root.
 */
const resolveShadowRoot = (element: Element): ShadowRoot | null =>
  element instanceof HTMLElement ? chrome.dom.openOrClosedShadowRoot(element) : element.shadowRoot;

/**
 * Not listed in the manifest: the side panel injects it on demand with
 * chrome.scripting.executeScript, so the extension needs no host permissions.
 */
export default defineContentScript({
  registration: 'runtime',
  main() {
    const scope = globalThis as typeof globalThis & { [INSTALLED_FLAG]?: true };
    if (scope[INSTALLED_FLAG]) return;
    scope[INSTALLED_FLAG] = true;

    const scan = createScanHandler(createPageHost({ resolveShadowRoot }));
    chrome.runtime.onConnect.addListener((port) => {
      if (port.name === SCAN_PORT_NAME) handleOperation(chromePortTransport(port), scanOperation, scan);
    });
  },
});
