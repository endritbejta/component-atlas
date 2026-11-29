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

export function ScanFailureView({ failure }: { failure: ScanFailure }) {
  return (
    <p className="notice" role="alert" data-testid="scan-error" data-code={failure.code}>
      {COPY[failure.code](failure)}
    </p>
  );
}
