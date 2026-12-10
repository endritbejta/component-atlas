import type { Progress } from '../../shared/review-queue';

/** A labelled progress bar that screen readers announce as "done of total". */
export function ProgressBar({ label, progress }: { readonly label: string; readonly progress: Progress }) {
  const { done, total } = progress;
  return (
    <div className="progress">
      <span className="progress-label">{label}</span>
      <progress
        aria-label={label}
        value={done}
        max={Math.max(total, 1)}
        aria-valuetext={`${done} of ${total}`}
      />
      <span className="progress-count">
        {done} / {total}
      </span>
    </div>
  );
}
