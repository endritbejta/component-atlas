import { test as base, expect, type ConsoleMessage, type Page } from '@playwright/test';
import { ExtensionBrowser } from './extension-browser';

/** A test with a fresh Chromium running the unpacked extension. */
export const test = base.extend<{ extension: ExtensionBrowser }>({
  // Playwright requires the destructuring pattern even when no fixtures are used.
  // eslint-disable-next-line no-empty-pattern
  extension: async ({}, use) => {
    const extension = await ExtensionBrowser.launch();
    await use(extension);
    await extension.close();
  },
});

export { expect };

/** Collects a page's console errors and uncaught exceptions from now on. */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message: ConsoleMessage) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}
