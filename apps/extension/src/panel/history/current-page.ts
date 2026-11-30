import { pageIdentity, type PageIdentity } from '@component-atlas/storage';
import { resolveTargetTabId } from '../target-tab';

/**
 * The page the panel's target tab shows, for its history before any scan.
 * Chrome tells the extension a tab's URL only while it has access to the tab
 * (the toolbar click's activeTab grant), so this is null without it.
 */
export async function currentPage(): Promise<PageIdentity | null> {
  try {
    const tab = await chrome.tabs.get(await resolveTargetTabId());
    return tab.url === undefined ? null : pageIdentity(tab.url);
  } catch {
    return null; // no tab, or no access to it: the history waits for a scan
  }
}
