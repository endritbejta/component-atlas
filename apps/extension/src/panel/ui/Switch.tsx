import type { ComponentPropsWithRef } from 'react';
import { classNames } from './class-names';

interface SwitchProps extends Omit<ComponentPropsWithRef<'button'>, 'type' | 'aria-pressed'> {
  on: boolean;
}

/**
 * An on/off control drawn as a switch. A toggle button underneath
 * (`aria-pressed`), so its accessible name stays its label, such as "X-ray".
 */
export function Switch({ on, className, children, ...rest }: SwitchProps) {
  return (
    <button type="button" className={classNames('switch', className)} aria-pressed={on} {...rest}>
      <span className="switch__track" aria-hidden="true">
        <span className="switch__thumb" />
      </span>
      {children}
    </button>
  );
}
