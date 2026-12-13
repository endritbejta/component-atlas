import type { ReactNode } from 'react';
import { classNames } from './class-names';
import { Icon } from './Icon';

/**
 * `info`: something to know (a saved scan is shown); `warning`: the result may
 * be incomplete or stale; `error`: something failed. The tone shows as a bar
 * and an icon only: the palette's status colours are too light for text, so
 * the words stay in primary text and carry the meaning on their own.
 */
export type NoticeTone = 'info' | 'warning' | 'error';

const ICONS = { info: 'info', warning: 'warning', error: 'error' } as const;

interface NoticeProps {
  tone: NoticeTone;
  /** `alert` interrupts a screen reader; `status` waits for it. Failures alert, the rest are status. */
  role: 'alert' | 'status';
  children: ReactNode;
  testId?: string | undefined;
  /** Extra data attributes the tests read, such as a failure's code. */
  data?: Readonly<Record<`data-${string}`, string>> | undefined;
  /** `inline` for a notice inside a row of controls rather than above a view. */
  inline?: boolean;
  className?: string | undefined;
}

export function Notice({ tone, role, children, testId, data, inline = false, className }: NoticeProps) {
  const Element = inline ? 'span' : 'p';
  return (
    <Element
      className={classNames('notice', `notice--${tone}`, inline && 'notice--inline', className)}
      role={role}
      data-testid={testId}
      data-tone={tone}
      {...data}
    >
      <Icon name={ICONS[tone]} />
      <span className="notice__body">{children}</span>
    </Element>
  );
}
