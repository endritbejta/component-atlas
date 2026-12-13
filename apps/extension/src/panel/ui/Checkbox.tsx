import type { ReactNode } from 'react';

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  title?: string | undefined;
  testId?: string | undefined;
}

/** A native checkbox with its label: the box is drawn by CSS, the input keeps its keyboard and form behaviour. */
export function Checkbox({ checked, onChange, children, title, testId }: CheckboxProps) {
  return (
    <label className="check" title={title}>
      <input
        type="checkbox"
        data-testid={testId}
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      {children}
    </label>
  );
}
