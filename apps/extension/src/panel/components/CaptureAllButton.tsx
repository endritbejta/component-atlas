import { formatCount } from '../format';
import type { Thumbnails } from '../thumbnails/use-thumbnails';

/** Scrolls the page to every component not captured yet; shows its progress and cancels it. */
export function CaptureAllButton({ thumbnails }: { thumbnails: Thumbnails }) {
  const { progress } = thumbnails.state;
  if (progress) {
    return (
      <span className="capture-progress" role="status" data-testid="capture-progress">
        Capturing {formatCount(progress.done)}/{formatCount(progress.total)}
        <button type="button" className="link" onClick={thumbnails.cancelCaptureAll}>
          Stop
        </button>
      </span>
    );
  }
  if (!thumbnails.captureAll) return null;
  return (
    <button
      type="button"
      className="secondary"
      data-testid="capture-all"
      title="Scroll through the page to capture a thumbnail of every component, then scroll back"
      onClick={thumbnails.captureAll}
    >
      Capture all
    </button>
  );
}
