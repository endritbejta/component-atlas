import { useEffect, useRef, type ReactNode } from 'react';

export interface DialogProps {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/**
 * A modal dialog: focus moves into it (its first field), Esc or a click
 * outside closes it, and focus returns where it was. While one is open the
 * view's shortcuts are off, so keys reach its fields.
 */
export function Dialog({ title, onClose, children }: DialogProps) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const first = card.current?.querySelector<HTMLElement>('input, select, textarea, button, [tabindex]');
    (first ?? card.current)?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  return (
    <div className="help" onClick={onClose}>
      <div
        ref={card}
        className="help-card dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(event) => {
          event.stopPropagation();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}
