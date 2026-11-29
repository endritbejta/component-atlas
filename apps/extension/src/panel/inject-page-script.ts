import { OperationError } from '@component-atlas/messaging';
import type { ScanErrorCode } from '@component-atlas/schema';
import { PAGE_SCRIPT_PATH } from '../config';
import { classifyInjectionFailure, isRestrictedUrl } from './restricted-pages';

/**
 * Injects the page script into the tab's top frame. Re-injecting is harmless:
 * the script installs itself once per page.
 * Throws an OperationError with `restricted_page`, `no_access` or `internal`.
 */
export async function injectPageScript(tabId: number): Promise<void> {
  // tab.url is only visible once we have access, so this catches only some
  // restricted pages early; the rest fail in executeScript and are classified there.
  const { url } = await chrome.tabs.get(tabId);
  if (url !== undefined && isRestrictedUrl(url)) {
    throw new OperationError<ScanErrorCode>('restricted_page', url);
  }

  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: [PAGE_SCRIPT_PATH] });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new OperationError(classifyInjectionFailure(message), message);
  }
}
