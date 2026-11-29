import { createPageHost } from '@component-atlas/extractor';
import { handleOperation } from '@component-atlas/messaging';
import { scanOperation } from '@component-atlas/schema';
import { PAGE_PORT_NAME } from '../config';
import { servePageOperations } from '../content/page-operations';
import { PageSession } from '../content/page-session';
import { createScanHandler } from '../content/scan-page';
import { chromePortTransport } from '../messaging/chrome-port-transport';

// Each scan re-injects this file into the same isolated world; this flag keeps
// it to one session and one onConnect listener per page.
const INSTALLED_FLAG = Symbol.for('component-atlas.page-script-installed');

/**
 * An extension can see closed shadow roots too, which pages and Playwright
 * cannot. The API only takes HTML elements; others fall back to the open root.
 */
const resolveShadowRoot = (element: Element): ShadowRoot | null =>
  element instanceof HTMLElement ? chrome.dom.openOrClosedShadowRoot(element) : element.shadowRoot;

/**
 * The page script: scans the page and serves the panel's highlight, measure
 * and scrollTo commands over one port. Not listed in the manifest: the side
 * panel injects it on demand with chrome.scripting.executeScript, so the
 * extension needs no host permissions.
 */
export default defineContentScript({
  registration: 'runtime',
  main() {
    const scope = globalThis as typeof globalThis & { [INSTALLED_FLAG]?: true };
    if (scope[INSTALLED_FLAG]) return;
    scope[INSTALLED_FLAG] = true;

    const session = new PageSession(document);
    const scan = createScanHandler(createPageHost({ resolveShadowRoot }), session);
    chrome.runtime.onConnect.addListener((port) => {
      if (port.name !== PAGE_PORT_NAME) return;
      const transport = chromePortTransport(port);
      const release = session.connect();
      const stops = [
        handleOperation(transport, scanOperation, scan),
        servePageOperations(transport, session),
      ];
      transport.onClose(() => {
        for (const stop of stops) stop();
        release();
      });
    });
  },
});
