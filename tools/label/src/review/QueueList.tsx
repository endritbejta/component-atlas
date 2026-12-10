import type { PageLabels, PageReview } from '@component-atlas/schema';
import { useEffect, useRef } from 'react';
import { entryKey, isDone, type QueueEntry } from '../../shared/review-queue';

export interface QueueListProps {
  readonly queue: readonly QueueEntry[];
  readonly index: number;
  readonly labels: PageLabels;
  readonly review: PageReview;
  readonly onSelect: (index: number) => void;
}

/** The page's queue: suspected-error items first, then its components; done ones ticked. */
export function QueueList({ queue, index, labels, review, onSelect }: QueueListProps) {
  const current = useRef<HTMLLIElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' });
  }, [index]);
  return (
    <nav className="queue" aria-label="Review queue">
      <ol>
        {queue.map((entry, at) => {
          const done = isDone(entry, review);
          return (
            <li
              key={entryKey(entry)}
              ref={at === index ? current : undefined}
              aria-current={at === index ? 'true' : undefined}
              className={`${done ? 'done' : 'open'}${at === index ? ' current' : ''}`}
              data-testid={`queue-${entryKey(entry)}`}
            >
              <button
                type="button"
                onClick={() => {
                  onSelect(at);
                }}
              >
                <span className="tick" aria-label={done ? 'done' : 'open'}>
                  {done ? '✓' : '○'}
                </span>
                {entry.kind === 'item' ? (
                  <span className="entry-title">
                    <span className={`kind ${entry.item.kind}`}>{entry.item.kind}</span>
                    {entry.item.question}
                  </span>
                ) : (
                  <span className="entry-title">{componentTitle(labels, entry.componentId)}</span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function componentTitle(labels: PageLabels, id: string): string {
  const component = labels.components.find((c) => c.id === id);
  return component ? `${component.name} ×${component.instances.length}` : id;
}
