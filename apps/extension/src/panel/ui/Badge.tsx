import type { ReactNode } from 'react';

/** A small label beside a name: `neutral` for facts (landmark, hidden), `accent` for the user's own marks (edited). */
export function Badge({
  tone = 'neutral',
  children,
  testId,
  title,
}: {
  tone?: 'neutral' | 'accent';
  children: ReactNode;
  testId?: string | undefined;
  title?: string | undefined;
}) {
  return (
    <span className={`badge badge--${tone}`} data-testid={testId} title={title}>
      {children}
    </span>
  );
}
