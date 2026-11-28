import { toOperationError } from '@component-atlas/messaging';
import { scanOperation, type ScanErrorCode, type ScanResult } from '@component-atlas/schema';
import { useCallback, useRef, useState } from 'react';
import { scanTab } from './scan-tab';
import { resolveTargetTabId } from './target-tab';

export interface ScanFailure {
  code: ScanErrorCode;
  message: string;
  /**
   * "Allow access to file URLs" is off. Chrome then hides file:// tabs from the
   * extension entirely, so a local file can't be told apart from `no_access`.
   */
  fileAccessOff: boolean;
}

export type ScanState =
  | { status: 'idle' }
  | { status: 'scanning'; elementsSoFar: number }
  | { status: 'done'; result: ScanResult }
  | { status: 'failed'; failure: ScanFailure };

async function describeFailure(error: unknown): Promise<ScanFailure> {
  const { code, message } = toOperationError(scanOperation, error);
  const fileAccessOff = code === 'no_access' && !(await chrome.extension.isAllowedFileSchemeAccess());
  return { code, message, fileAccessOff };
}

/** Scan state for the panel: start a scan of the target tab, follow its progress, cancel it. */
export function useScan() {
  const [state, setState] = useState<ScanState>({ status: 'idle' });
  const inFlight = useRef<AbortController | null>(null);

  const start = useCallback(async () => {
    const controller = new AbortController();
    inFlight.current = controller;
    setState({ status: 'scanning', elementsSoFar: 0 });
    try {
      const result = await scanTab(await resolveTargetTabId(), {
        signal: controller.signal,
        onProgress: ({ elementsSoFar }) => {
          setState({ status: 'scanning', elementsSoFar });
        },
      });
      setState({ status: 'done', result });
    } catch (error) {
      setState({ status: 'failed', failure: await describeFailure(error) });
    } finally {
      inFlight.current = null;
    }
  }, []);

  const cancel = useCallback(() => {
    inFlight.current?.abort();
  }, []);

  return { state, start, cancel };
}
