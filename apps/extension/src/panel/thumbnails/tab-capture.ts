import { TAB_CAPTURE_FORMAT } from '../../config';
import { CaptureError, type CaptureErrorCode } from './errors';

/**
 * Captures what the scanned tab shows now. `captureVisibleTab` captures
 * whichever tab is showing in the window, so the scanned tab must be it.
 * @throws CaptureError `tab_hidden`, `page_gone`, `no_access`, `rate_limited` or `image_failed`
 */
export async function captureTab(tabId: number): Promise<Blob> {
  const tab = await chrome.tabs.get(tabId).catch((error: unknown) => {
    throw new CaptureError('page_gone', 'The scanned tab was closed.', { cause: error });
  });
  if (!tab.active)
    throw new CaptureError('tab_hidden', 'The scanned tab is not the one showing in its window.');
  let dataUrl: string;
  try {
    dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, TAB_CAPTURE_FORMAT);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CaptureError(classifyCaptureFailure(message), message, { cause: error });
  }
  try {
    return await (await fetch(dataUrl)).blob();
  } catch (error) {
    throw new CaptureError('image_failed', 'The capture could not be read.', { cause: error });
  }
}

/**
 * Maps a `captureVisibleTab` rejection to a capture error code. Chrome only
 * reports these as text. Observed in Chromium 159: "Either the '<all_urls>'
 * or 'activeTab' permission is required." (after the tab went to another
 * origin, or on a page the grant does not cover). The rate refusal names its
 * quota, `MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND`; Playwright's Chromium
 * does not enforce it, so that one is matched on the constant's name alone.
 */
export function classifyCaptureFailure(message: string): CaptureErrorCode {
  const text = message.toLowerCase();
  if (text.includes('max_capture_visible_tab_calls_per_second')) return 'rate_limited';
  if (
    text.includes('permission') ||
    text.includes('cannot access') || // chrome:// and other extensions' pages
    text.includes('cannot be scripted') // the Chrome Web Store
  )
    return 'no_access';
  if (text.includes('no tab with id') || text.includes('no window with id')) return 'page_gone';
  return 'image_failed';
}

/**
 * Calls `listener` whenever `tabId` becomes the active tab of its window: the
 * moment a capture blocked by `tab_hidden` can go ahead. Returns its removal.
 */
export function onTabShown(tabId: number, listener: () => void): () => void {
  const onActivated = ({ tabId: activated }: chrome.tabs.OnActivatedInfo) => {
    if (activated === tabId) listener();
  };
  chrome.tabs.onActivated.addListener(onActivated);
  return () => {
    chrome.tabs.onActivated.removeListener(onActivated);
  };
}

export const isRateLimited = (error: unknown): boolean =>
  error instanceof CaptureError && error.code === 'rate_limited';
