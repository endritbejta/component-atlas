import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

interface StatTileProps {
  icon: IconName;
  value: ReactNode;
  label: ReactNode;
  title?: string | undefined;
  testId?: string | undefined;
}

/** One figure of the scan summary: an icon, the number, and what it counts underneath. */
export function StatTile({ icon, value, label, title, testId }: StatTileProps) {
  return (
    <span className="stat" title={title} data-testid={testId}>
      <span className="stat__value">
        <Icon name={icon} />
        {value}
      </span>
      <span className="stat__label">{label}</span>
    </span>
  );
}
