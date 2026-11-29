import type { Transport, Unsubscribe } from '@component-atlas/messaging';
import { PAGE_PORT_NAME } from '../config';
import { chromePortTransport } from '../messaging/chrome-port-transport';
import { injectPageScript } from './inject-page-script';

/**
 * One port from the panel to a tab's page script, kept open from the scan
 * through every highlight after it. It closes when the page goes away
 * (navigation, reload, tab closed), which also ends every operation on it.
 */
export class PageConnection {
  #closed = false;

  private constructor(
    readonly tabId: number,
    private readonly port: chrome.runtime.Port,
    readonly transport: Transport,
  ) {
    transport.onClose(() => {
      this.#closed = true;
    });
  }

  /** Injects the page script and connects to it. @throws OperationError `restricted_page`, `no_access` or `internal` */
  static async open(tabId: number): Promise<PageConnection> {
    await injectPageScript(tabId);
    const port = chrome.tabs.connect(tabId, { name: PAGE_PORT_NAME, frameId: 0 });
    return new PageConnection(tabId, port, chromePortTransport(port));
  }

  get closed(): boolean {
    return this.#closed;
  }

  /** Fires when the page closes the connection; not when this side disconnects. */
  onClose(listener: (reason: string) => void): Unsubscribe {
    return this.transport.onClose(listener);
  }

  disconnect(): void {
    this.#closed = true;
    this.port.disconnect();
  }
}
