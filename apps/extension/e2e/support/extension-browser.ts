import { chromium, type BrowserContext, type Page, type Worker } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BrowserCdp } from './cdp';

const EXTENSION_DIR = path.resolve(import.meta.dirname, '../../.output/chrome-mv3');

/**
 * Room a page's window leaves beside and above its viewport: the side panel
 * (about 390 px wide when it opens, wider if resized) and the browser's tab
 * strip and toolbar (about 95 px). More than enough costs nothing, since the
 * capturer crops to the viewport.
 */
const SIDE_PANEL_ALLOWANCE_PX = 600;
const BROWSER_UI_ALLOWANCE_PX = 200;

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

  /**
   * Makes `page`'s window large enough to show its whole emulated viewport
   * beside the side panel. Playwright lays the page out at the viewport it
   * was given whatever the window's size, but `captureVisibleTab` captures
   * only what the window shows: in a window the viewport's size, the side
   * panel the toolbar click opens and the browser's own UI hide its right and
   * bottom, so thumbnails there could never be taken. In Chrome as users run
   * it the viewport is what the window shows, and the capture is all of it.
   */
  async fitWindowToViewport(page: Page): Promise<void> {
    const viewport = page.viewportSize();
    if (!viewport) return; // no emulation: the page is laid out in what the window shows
    const { windowId } = await this.cdp.send<{ windowId: number }>('Browser.getWindowForTarget', {
      targetId: await this.#targetId(page, 'page'),
    });
    await this.cdp.send('Browser.setWindowBounds', {
      windowId,
      bounds: {
        width: viewport.width + SIDE_PANEL_ALLOWANCE_PX,
        height: viewport.height + BROWSER_UI_ALLOWANCE_PX,
      },
    });
  }

  /** Simulates clicking the extension's toolbar icon while `page` is the active tab. */
  async clickToolbarIcon(page: Page): Promise<void> {
    // triggerAction wants the `tab` target, not the page in it.
    const targetId = await this.#targetId(page, 'tab');
    await this.cdp.send('Extensions.triggerAction', { id: this.extensionId, targetId });
  }

  /** The browser-level id of the `type` target showing `page`. */
  async #targetId(page: Page, type: 'tab' | 'page'): Promise<string> {
    const { targetInfos } = await this.cdp.send<{ targetInfos: TargetInfo[] }>('Target.getTargets', {
      filter: [{}], // include `tab` targets, which the default filter leaves out
    });
    const target = targetInfos.find((info) => info.type === type && info.url === page.url());
    if (!target) throw new Error(`No ${type} target for ${page.url()}`);
    return target.targetId;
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
