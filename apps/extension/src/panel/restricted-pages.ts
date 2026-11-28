import type { ScanErrorCode } from '@component-atlas/schema';

const RESTRICTED_SCHEMES = new Set([
  'about:',
  'chrome:',
  'chrome-extension:',
  'chrome-untrusted:',
  'devtools:',
  'edge:',
  'view-source:',
]);

/**
 * True for URLs Chrome never lets extensions script, whatever the permissions.
 * `file:` is not here: it depends on the "Allow access to file URLs" toggle.
 */
export function isRestrictedUrl(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname, pathname } = new URL(url);
  return (
    RESTRICTED_SCHEMES.has(protocol) ||
    hostname === 'chromewebstore.google.com' ||
    (hostname === 'chrome.google.com' && pathname.startsWith('/webstore'))
  );
}

/**
 * Maps a chrome.scripting.executeScript rejection to a scan error code.
 * Chrome only reports these failures as text, so this matches the messages
 * observed in Chromium 159 (see docs/spikes/active-tab.md).
 */
export function classifyInjectionFailure(message: string): ScanErrorCode {
  const text = message.toLowerCase();
  if (
    text.includes('cannot access a chrome') || // chrome://, chrome-extension://, chrome-untrusted://
    text.includes('cannot be scripted') // Chrome Web Store: "The extensions gallery cannot be scripted."
  ) {
    return 'restricted_page';
  }
  if (text.includes('must request permission')) return 'no_access';
  return 'internal';
}
