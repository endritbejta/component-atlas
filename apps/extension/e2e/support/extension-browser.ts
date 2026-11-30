import { chromium, type BrowserContext, type Page, type Worker } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BrowserCdp } from './cdp';

const EXTENSION_DIR = path.resolve(import.meta.dirname, '../../.output/chrome-mv3');

export interface LaunchOptions {
  /** The pages' viewport; Playwright's default is 1280x720. */
  viewport?: { width: number; height: number };
  /**
   * Block page service workers. Needed to replay a recorded page: requests a
   * service worker answers never reach Playwright's routes. The extension's
   * own worker is unaffected.
   */
  blockPageServiceWorkers?: boolean;
}

interface TargetInfo {
  type: string;
  url: string;
  targetId: string;
}

/** Chromium with the built extension loaded, plus the few browser-level actions the tests need. */
export class ExtensionBrowser {
  #closed = false;

  private constructor(
    readonly context: BrowserContext,
    readonly extensionId: string,
    readonly userDataDir: string,
    private readonly serviceWorker: Worker,
    private readonly cdp: BrowserCdp,
  ) {}

  /** Launches a fresh profile, or relaunches `userDataDir` to pick up settings that need a restart. */
  static async launch(
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'component-atlas-e2e-')),
    options: LaunchOptions = {},
  ) {
    if (!fs.existsSync(path.join(EXTENSION_DIR, 'manifest.json'))) {
      throw new Error(`Run \`pnpm build\` first: ${EXTENSION_DIR} is missing.`);
    }
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium', // branded Chrome ignores --load-extension
      args: [
        `--disable-extensions-except=${EXTENSION_DIR}`,
        `--load-extension=${EXTENSION_DIR}`,
        '--enable-unsafe-extension-debugging', // enables the CDP Extensions domain
        '--remote-debugging-port=0', // a browser-level endpoint to call it on
      ],
      ...(options.viewport && { viewport: options.viewport }),
      ...(options.blockPageServiceWorkers && { serviceWorkers: 'block' as const }),
    });
    const serviceWorker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const extensionId = new URL(serviceWorker.url()).host;
    const cdp = await BrowserCdp.connect(userDataDir);
    return new ExtensionBrowser(context, extensionId, userDataDir, serviceWorker, cdp);
  }

  /** The browser's product and version, e.g. `Chrome/159.0.8154.6`. */
  async browserVersion(): Promise<string> {
    const { product } = await this.cdp.send<{ product: string }>('Browser.getVersion', {});
    return product;
  }

  /**
   * Opens `url` in the first tab and returns the page with its chrome.tabs id.
   * `waitUntil` as in page.goto; `domcontentloaded` for pages whose `load`
   * may never fire (long-polling third parties).
   */
  async openTab(
    url: string,
    { waitUntil = 'load' }: { waitUntil?: 'load' | 'domcontentloaded' } = {},
  ): Promise<{ page: Page; tabId: number }> {
    const page = this.context.pages()[0] ?? (await this.context.newPage());
    await page.goto(url, { waitUntil });
    await page.bringToFront();
    // chrome.tabs.query({ url }) would need host access we don't have, so read the active tab.
    const tabId = await this.serviceWorker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      return tab?.id;
    });
    if (tabId === undefined) throw new Error(`No tab id for ${url}`);
    return { page, tabId };
  }

  /** Simulates clicking the extension's toolbar icon while `page` is the active tab. */
  async clickToolbarIcon(page: Page): Promise<void> {
    const { targetInfos } = await this.cdp.send<{ targetInfos: TargetInfo[] }>('Target.getTargets', {
      filter: [{}], // include `tab` targets, which triggerAction requires
    });
    const tab = targetInfos.find((target) => target.type === 'tab' && target.url === page.url());
    if (!tab) throw new Error(`No tab target for ${page.url()}`);
    await this.cdp.send('Extensions.triggerAction', { id: this.extensionId, targetId: tab.targetId });
  }

  /**
   * Opens the side panel's page in a normal tab, aimed at `tabId`; Playwright
   * can't drive the real side panel. By default the tab opens in the page's
   * window, which hides the page. `ownWindow` opens it in a window of its own
   * instead, so the page stays the visible tab of its window, as it is beside
   * the real side panel: a hidden page has its timers throttled and paints
   * nothing, which would distort timings and thumbnails.
   */
  async openPanel(tabId: number, { ownWindow = false } = {}): Promise<Page> {
    const url = `chrome-extension://${this.extensionId}/sidepanel.html?tabId=${tabId}`;
    if (!ownWindow) {
      const panel = await this.context.newPage();
      await panel.goto(url);
      return panel;
    }
    const opened = this.context.waitForEvent('page', (page) => page.url() === url);
    await this.cdp.send('Target.createTarget', { url, newWindow: true });
    const panel = await opened;
    await panel.waitForLoadState();
    return panel;
  }

  /** Turns off "Allow access to file URLs" (on by default for --load-extension) and relaunches to apply it. */
  async withFileAccessOff(): Promise<ExtensionBrowser> {
    const settings = this.context.pages()[0] ?? (await this.context.newPage());
    await settings.goto(`chrome://extensions/?id=${this.extensionId}`);
    const toggle = settings.getByRole('switch', { name: /Allow access to file URLs/ });
    await toggle.click();
    if (await toggle.isChecked()) throw new Error('Could not turn off file access.');
    await this.close({ keepProfile: true });
    return ExtensionBrowser.launch(this.userDataDir);
  }

  /** Idempotent: a browser relaunched by withFileAccessOff() leaves the original already closed. */
  async close({ keepProfile = false } = {}) {
    if (this.#closed) return;
    this.#closed = true;
    this.cdp.close();
    await this.context.close();
    if (!keepProfile) fs.rmSync(this.userDataDir, { recursive: true, force: true });
  }
}
