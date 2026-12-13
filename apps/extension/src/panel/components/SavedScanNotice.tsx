import { formatTime } from '../format';
import { Button, Notice } from '../ui';

/** Whether a saved scan's instances can be outlined on the live page, and why not. */
export type OutlineState =
  /** The live page's latest scan has the same snapshot: its node ids are this scan's. */
  | 'live'
  /** The page was scanned since, and its snapshot differs. */
  | 'changed'
  /** Nothing has been scanned in this panel yet, so nothing tells whether the page still matches. */
  | 'unknown';

interface SavedScanNoticeProps {
  scannedAt: number;
  outlines: OutlineState;
  onRescan: () => void;
  /** Present when a live scan is there to go back to. */
  onBackToLive?: (() => void) | undefined;
}

const OUTLINE_COPY: Readonly<Record<OutlineState, string>> = {
  live: 'The live page still matches it, so its instances are outlined.',
  changed: 'The page has changed since, so its instances can’t be outlined.',
  unknown: 'Scan the page to outline instances: until then nothing tells whether it still matches.',
};

/** The banner over a saved scan: read-only, and whether the page can show its instances. */
export function SavedScanNotice({ scannedAt, outlines, onRescan, onBackToLive }: SavedScanNoticeProps) {
  return (
    <Notice tone="info" role="status" testId="saved-scan" data={{ 'data-outlines': outlines }}>
      Saved scan from {formatTime(scannedAt)}, read-only. {OUTLINE_COPY[outlines]}{' '}
      {onBackToLive ? (
        <Button variant="link" onClick={onBackToLive}>
          Back to the live scan
        </Button>
      ) : (
        <Button variant="link" onClick={onRescan}>
          Rescan
        </Button>
      )}
    </Notice>
  );
}
