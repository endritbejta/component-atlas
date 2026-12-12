import { useEffect, useRef } from 'react';
import type { HelpEntry } from '../shortcuts';

export interface HelpProps {
  readonly entries: readonly HelpEntry[];
  /** A line on how to work in this view. */
  readonly note: string;
  readonly onClose: () => void;
}

/** The shortcut list of the current view, as a modal dialog that Esc or a click outside closes. */
export function Help({ entries, note, onClose }: HelpProps) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    card.current?.focus();
  }, []);
  return (
    <div className="help" role="dialog" aria-modal="true" aria-label="Shortcuts" onClick={onClose}>
      <div
        ref={card}
        className="help-card"
        tabIndex={-1}
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        <h2>Shortcuts</h2>
        <table>
          <tbody>
            {entries.map((item) => (
              <tr key={item.label}>
                <th>
                  <kbd>{item.label}</kbd>
                </th>
                <td>{item.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>{note}</p>
      </div>
    </div>
  );
}
