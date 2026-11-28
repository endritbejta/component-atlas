import { callOperation, type CallOptions } from '@component-atlas/messaging';
import { scanOperation, type ScanResult } from '@component-atlas/schema';
import { SCAN_PORT_NAME } from '../config';
import { chromePortTransport } from '../messaging/chrome-port-transport';
import { injectScanner } from './inject-scanner';

/** Injects the scanner into `tabId` and runs one scan over a fresh port. */
export async function scanTab(
  tabId: number,
  options: CallOptions<typeof scanOperation>,
): Promise<ScanResult> {
  await injectScanner(tabId);
  const port = chrome.tabs.connect(tabId, { name: SCAN_PORT_NAME, frameId: 0 });
  try {
    return await callOperation(chromePortTransport(port), scanOperation, {}, options);
  } finally {
    port.disconnect();
  }
}
