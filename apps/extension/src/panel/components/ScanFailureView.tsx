import { Notice, type NoticeTone } from '../ui';
import type { ScanFailure, ScanFailureCode } from '../use-scan';

const FILE_ACCESS_HINT =
  'For local files, also turn on “Allow access to file URLs” for Component Atlas in chrome://extensions.';

// Record<ScanFailureCode, …> makes adding an error code without user-facing copy a type error.
const COPY: Record<ScanFailureCode, (failure: ScanFailure) => string> = {
  restricted_page: () =>
    "Can't scan this page. Chrome doesn't let extensions read browser pages (chrome://), the Chrome Web Store, or other extensions' pages.",
  no_access: ({ fileAccessOff }) =>
    'Component Atlas needs your OK to read this tab. Click the Component Atlas toolbar icon, then scan again. ' +
    '(Access resets when the tab moves to another site.)' +
    (fileAccessOff ? ` ${FILE_ACCESS_HINT}` : ''),
  cancelled: () => 'Scan cancelled.',
  invalid_snapshot: ({ message }) => `The page produced a snapshot the engine can't read: ${message}`,
  internal: ({ message }) => `Scan failed: ${message}`,
};

/** A page the extension may not read, or may not read yet, is a warning; the rest failed. */
const TONE: Record<ScanFailureCode, NoticeTone> = {
  restricted_page: 'warning',
  no_access: 'warning',
  cancelled: 'info',
  invalid_snapshot: 'error',
  internal: 'error',
};

export function ScanFailureView({ failure }: { failure: ScanFailure }) {
  return (
    <Notice tone={TONE[failure.code]} role="alert" testId="scan-error" data={{ 'data-code': failure.code }}>
      {COPY[failure.code](failure)}
    </Notice>
  );
}
