import { OperationError } from '@component-atlas/messaging';

/**
 * The tab to scan: the active tab of the panel's window, or `?tabId=` when the
 * panel's page is opened in a normal tab (the E2E tests do this, since
 * Playwright can't drive the real side panel).
 */
export async function resolveTargetTabId(search = location.search): Promise<number> {
  const override = new URLSearchParams(search).get('tabId');
  if (override !== null) {
    const tabId = Number(override);
    if (!Number.isInteger(tabId)) throw new OperationError('internal', `Invalid ?tabId=${override}`);
    return tabId;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new OperationError('internal', 'There is no active tab to scan.');
  return tab.id;
}
