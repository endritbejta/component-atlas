import { useCallback, useState } from 'react';
import type { ReviewPageData } from '../../shared/protocol';
import { isComplete, pageProgress } from '../../shared/review-queue';
import { useReviewer } from '../hooks';
import { humanReviewer, reviewedByLine, signedByPerson } from '../reviewer';
import type { ReviewStep } from '../route';
import { LabelStep } from './LabelStep';
import { NameStep } from './NameStep';
import { ProgressBar } from './ProgressBar';
import { useReviewSession, type SaveState } from './useReviewSession';

export interface PageReviewProps {
  readonly data: ReviewPageData;
  readonly step: ReviewStep;
  /** Every page's slug in the suggested order, for next and previous page. */
  readonly order: readonly string[];
  readonly onStep: (step: ReviewStep) => void;
  readonly onPage: (slug: string) => void;
  readonly onOverview: () => void;
}

/** Callbacks both steps share, so a key means the same thing in each. */
export interface PageNavigation {
  readonly toPage: (delta: 1 | -1) => void;
  readonly toStep: (step: ReviewStep) => void;
  readonly toOverview: () => void;
  readonly say: (message: string) => void;
}

/**
 * One page under review: its labels first, then, once the reviewer marks the
 * labels reviewed, the engine's unmatched High components for name verdicts.
 * Every change autosaves; leaving the page waits for the save.
 */
export function PageReview({ data, step, order, onStep, onPage, onOverview }: PageReviewProps) {
  const handle = useReviewSession(data);
  const { session, flush } = handle;
  const [reviewer, setReviewer] = useReviewer();
  const [message, setMessage] = useState('');
  const reviewed = session.labels.status === 'reviewed';
  // An AI pass can be signed over by a person without editing anything; a person's review is final.
  const canSign = !signedByPerson(session.labels);
  const progress = pageProgress(data.items, session.labels, session.review);
  const slug = data.page.slug;

  const leave = useCallback(
    (go: () => void) => {
      void flush().then(go);
    },
    [flush],
  );
  const navigation: PageNavigation = {
    toPage: (delta) => {
      const index = order.indexOf(slug);
      const next = order[(index + delta + order.length) % order.length];
      if (next !== undefined && next !== slug)
        leave(() => {
          onPage(next);
        });
    },
    toStep: (next) => {
      if (next === 'names' && !reviewed) {
        setMessage('Name verdicts come after the labels: mark the page reviewed first (⇧R).');
        return;
      }
      leave(() => {
        onStep(next);
      });
    },
    toOverview: () => {
      leave(onOverview);
    },
    say: setMessage,
  };

  const markReviewed = () => {
    const name = reviewer.trim();
    if (name === '') {
      setMessage('Enter your name as reviewer first.');
      document.getElementById('reviewer')?.focus();
      return;
    }
    const open =
      progress.items.total - progress.items.done + (progress.components.total - progress.components.done);
    if (open > 0 && !window.confirm(`${open} entries are still open. Mark ${slug} reviewed anyway?`)) return;
    handle.dispatch({ type: 'markReviewed', reviewer: humanReviewer(name) });
    setMessage(`${slug} is reviewed. Press V for the name verdicts.`);
  };

  return (
    <div className="review-page">
      <div className="toolbar">
        <strong>{slug}</strong>
        {data.page.split && <span className="split">{data.page.split}</span>}
        <span className={`status ${session.labels.status}`} data-testid="status">
          {reviewed ? reviewedByLine(session.labels) : 'draft'}
        </span>
        <nav aria-label="Review step" className="steps">
          <button
            type="button"
            aria-current={step === 'labels' ? 'step' : undefined}
            onClick={() => {
              navigation.toStep('labels');
            }}
          >
            1 Labels
          </button>
          <button
            type="button"
            aria-current={step === 'names' ? 'step' : undefined}
            aria-disabled={!reviewed}
            title={reviewed ? undefined : 'After the labels are reviewed'}
            onClick={() => {
              navigation.toStep('names');
            }}
          >
            2 Names <kbd>V</kbd>
          </button>
        </nav>
        <ProgressBar label="Suspected errors" progress={progress.items} />
        <ProgressBar label="Components" progress={progress.components} />
        <SaveIndicator state={handle.saveState} />
        <button type="button" onClick={handle.undo} disabled={!handle.canUndo}>
          Undo <kbd>⌘Z</kbd>
        </button>
        <button type="button" onClick={handle.redo} disabled={!handle.canRedo}>
          Redo
        </button>
        <label>
          Reviewer
          <input
            id="reviewer"
            aria-label="Reviewer"
            value={reviewer}
            onChange={(event) => {
              setReviewer(event.target.value);
            }}
          />
        </label>
        {step === 'labels' && (
          <button
            type="button"
            onClick={markReviewed}
            disabled={!canSign}
            className={isComplete(progress.items) && isComplete(progress.components) ? 'primary' : undefined}
          >
            Mark reviewed <kbd>⇧R</kbd>
          </button>
        )}
        <span className="message" role="status">
          {message}
        </span>
      </div>
      {step === 'labels' ? (
        <LabelStep data={data} handle={handle} navigation={navigation} onMarkReviewed={markReviewed} />
      ) : reviewed ? (
        <NameStep slug={slug} page={data.page} handle={handle} reviewer={reviewer} navigation={navigation} />
      ) : (
        <p className="hint">
          Name verdicts come after the labels: review the labels and mark the page reviewed first.
        </p>
      )}
    </div>
  );
}

function SaveIndicator({ state }: { readonly state: SaveState }) {
  const text =
    state.kind === 'failed'
      ? `Not saved: ${state.message}`
      : state.kind === 'saved'
        ? 'saved'
        : state.kind === 'saving'
          ? 'saving…'
          : 'unsaved';
  return (
    <span
      className={`save-state ${state.kind}`}
      data-testid="save-state"
      role={state.kind === 'failed' ? 'alert' : undefined}
    >
      {text}
    </span>
  );
}
