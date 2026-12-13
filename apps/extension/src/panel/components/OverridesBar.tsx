import type { Inventory } from '@component-atlas/inventory';
import type { OverridesController } from '../history/use-overrides';
import { Button, Notice } from '../ui';
import { UNMATCHED_COPY, describeOverride } from '../overrides/describe';

interface OverridesBarProps {
  inventory: Inventory;
  overrides: OverridesController;
  /** A saved scan: overrides show, but none can be made or undone here. */
  readOnly: boolean;
}

/**
 * The page's override log at a glance: how many apply, undo for the last one,
 * and every override that did not attach to this scan, with why, so none is
 * lost silently.
 */
export function OverridesBar({ inventory, overrides, readOnly }: OverridesBarProps) {
  const { outcomes } = inventory;
  const last = outcomes.at(-1);
  if (!last && !overrides.error) return null;
  const unmatched = outcomes.filter((outcome) => outcome.status === 'unmatched');

  return (
    <section
      className={`overrides${unmatched.length > 0 ? ' overrides--unmatched' : ''}`}
      data-testid="overrides"
      aria-label="Your overrides"
    >
      <div className="overrides-head">
        <span data-testid="override-count">
          {outcomes.length} {outcomes.length === 1 ? 'override' : 'overrides'}
          {unmatched.length > 0 && <strong> · {unmatched.length} unmatched</strong>}
        </span>
        {last && !readOnly && (
          <Button
            variant="link"
            data-testid="undo-override"
            title={`Undo: ${describeOverride(last.override)}`}
            onClick={() => void overrides.undo()}
          >
            Undo {describeOverride(last.override)}
          </Button>
        )}
      </div>
      {unmatched.length > 0 && (
        <ul className="unmatched" data-testid="unmatched-overrides">
          {unmatched.map((outcome) => (
            <li key={outcome.id} data-testid="unmatched-override" data-reason={outcome.reason}>
              <span>
                {describeOverride(outcome.override)}:{' '}
                <span className="muted">{UNMATCHED_COPY[outcome.reason]}</span>
              </span>
              {!readOnly && (
                <Button variant="link" onClick={() => void overrides.remove(outcome.id)}>
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {overrides.error && (
        <Notice tone="error" role="alert" testId="overrides-error">
          {overrides.error}
        </Notice>
      )}
    </section>
  );
}
