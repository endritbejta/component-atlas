import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReviewPageSummary } from '../../shared/protocol';
import { addProgress, minutesLeft, pageStage, type Progress } from '../../shared/review-queue';
import { Help } from '../components/Help';
import { useShortcuts } from '../hooks';
import { ProgressBar } from './ProgressBar';
import { OVERVIEW_SHORTCUTS, type OverviewCommand } from './shortcuts';

export interface OverviewProps {
  /** In the suggested order. */
  readonly pages: readonly ReviewPageSummary[];
  readonly onOpen: (slug: string) => void;
}

const STAGE_LABEL = {
  'in-progress': 'in progress',
  'not-started': 'not started',
  names: 'names left',
  done: 'done',
} as const;

const ZERO: Progress = { done: 0, total: 0 };

/** Every page with labels, its progress and the time left, in the suggested order. */
export function Overview({ pages, onOpen }: OverviewProps) {
  const [cursor, setCursor] = useState(() => {
    const first = pages.findIndex((page) => pageStage(page) !== 'done');
    return first === -1 ? 0 : first;
  });
  const [help, setHelp] = useState(false);
  const rows = useRef<(HTMLTableRowElement | null)[]>([]);

  useEffect(() => {
    rows.current[cursor]?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const run = useCallback(
    (command: OverviewCommand) => {
      switch (command) {
        case 'next': {
          setCursor((c) => Math.min(c + 1, pages.length - 1));
          return;
        }
        case 'previous': {
          setCursor((c) => Math.max(c - 1, 0));
          return;
        }
        case 'open': {
          const page = pages[cursor];
          if (page) onOpen(page.slug);
          return;
        }
        case 'help': {
          setHelp((open) => !open);
          return;
        }
        case 'escape': {
          setHelp(false);
          return;
        }
      }
    },
    [pages, cursor, onOpen],
  );
  useShortcuts(OVERVIEW_SHORTCUTS, run);

  const items = pages.reduce((sum, page) => addProgress(sum, page.items), ZERO);
  const components = pages.reduce((sum, page) => addProgress(sum, page.components), ZERO);
  const names = pages.reduce((sum, page) => addProgress(sum, page.names ?? ZERO), ZERO);
  const reviewed = pages.filter((page) => page.status === 'reviewed').length;
  const minutes = pages.reduce((sum, page) => sum + minutesLeft(page), 0);

  return (
    <div className="overview">
      <section className="overall" aria-label="Overall progress">
        <ProgressBar label="Pages reviewed" progress={{ done: reviewed, total: pages.length }} />
        <ProgressBar label="Suspected errors" progress={items} />
        <ProgressBar label="Components" progress={components} />
        <ProgressBar label="Name verdicts (reviewed pages)" progress={names} />
        <p className="hint">
          About {duration(minutes)} left by the planning figures (name verdicts count once a page is
          reviewed). <kbd>J</kbd> <kbd>K</kbd> move, <kbd>Enter</kbd> opens, <kbd>?</kbd> lists the keys.
        </p>
      </section>
      <table className="pages" aria-label="Pages to review">
        <thead>
          <tr>
            <th scope="col">Page</th>
            <th scope="col">Split</th>
            <th scope="col">Stage</th>
            <th scope="col">Suspected errors</th>
            <th scope="col">Components</th>
            <th scope="col">Name verdicts</th>
            <th scope="col">Minutes left</th>
          </tr>
        </thead>
        <tbody>
          {pages.map((page, index) => (
            <tr
              key={page.slug}
              ref={(row) => {
                rows.current[index] = row;
              }}
              aria-current={index === cursor ? 'true' : undefined}
              className={index === cursor ? 'cursor' : undefined}
              data-testid={`overview-${page.slug}`}
            >
              <th scope="row">
                <a
                  href={`?page=${encodeURIComponent(page.slug)}`}
                  onClick={(event) => {
                    event.preventDefault();
                    onOpen(page.slug);
                  }}
                >
                  {page.slug}
                </a>
              </th>
              <td>{page.split ?? '–'}</td>
              <td className={`stage ${pageStage(page)}`}>{STAGE_LABEL[pageStage(page)]}</td>
              <td>{fraction(page.items)}</td>
              <td>{fraction(page.components)}</td>
              <td>{page.names ? fraction(page.names) : 'after labels'}</td>
              <td>{Math.round(minutesLeft(page))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {help && (
        <Help
          entries={OVERVIEW_SHORTCUTS}
          note="Pages are listed in the suggested order: what you started, then the pages with the most suspected label errors."
          onClose={() => {
            setHelp(false);
          }}
        />
      )}
    </div>
  );
}

const fraction = ({ done, total }: Progress): string => (total === 0 ? '–' : `${done} / ${total}`);

/** "1 h 05 min", or "13 min" under an hour. */
export function duration(minutes: number): string {
  const total = Math.round(minutes);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return hours === 0 ? `${rest} min` : `${hours} h ${String(rest).padStart(2, '0')} min`;
}
