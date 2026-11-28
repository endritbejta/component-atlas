import { handleOperation } from '@component-atlas/messaging';
import { scanOperation } from '@component-atlas/schema';
import { SCAN_PORT_NAME } from '../config';
import { scanPage } from '../content/scan-page';
import { chromePortTransport } from '../messaging/chrome-port-transport';

// Each scan re-injects this file into the same isolated world; this flag keeps
// it to one onConnect listener per page.
const INSTALLED_FLAG = Symbol.for('component-atlas.scanner-installed');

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

    chrome.runtime.onConnect.addListener((port) => {
      if (port.name === SCAN_PORT_NAME) handleOperation(chromePortTransport(port), scanOperation, scanPage);
    });
  },
});
