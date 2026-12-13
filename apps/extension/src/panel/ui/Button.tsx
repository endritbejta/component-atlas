import type { ComponentPropsWithRef } from 'react';
import { classNames } from './class-names';
import { Icon, type IconName } from './Icon';

/**
 * `primary`: the one main action of a view (Scan page); `secondary`: every
 * other command; `ghost`: navigation that should not compete with content;
 * `danger`: confirms something that cannot be undone; `link`: an action inside
 * running text, such as a notice's "Rescan".
 */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'link';

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: ButtonVariant;
  icon?: IconName | undefined;
}

/** A button of the design's variants; `type` defaults to `button`, so none submits a form by accident. */
export function Button({
  variant = 'secondary',
  icon,
  className,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button type={type} className={classNames('btn', `btn--${variant}`, className)} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}
