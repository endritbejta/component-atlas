import { formatCount } from '../format';
import type { Thumbnails } from '../thumbnails/use-thumbnails';
import { Button } from '../ui';

/** Scrolls the page to every component not captured yet; shows its progress and cancels it. */
export function CaptureAllButton({ thumbnails }: { thumbnails: Thumbnails }) {
  const { progress } = thumbnails.state;
  if (progress) {
    return (
      <span className="capture-progress" role="status" data-testid="capture-progress">
        Capturing {formatCount(progress.done)}/{formatCount(progress.total)}
        <Button variant="link" onClick={thumbnails.cancelCaptureAll}>
          Stop
        </Button>
      </span>
    );
  }
  if (!thumbnails.captureAll) return null;
  return (
    <Button
      icon="capture"
      data-testid="capture-all"
      title="Scroll through the page to capture a thumbnail of every component, then scroll back"
      onClick={thumbnails.captureAll}
    >
      Capture all
    </Button>
  );
}
