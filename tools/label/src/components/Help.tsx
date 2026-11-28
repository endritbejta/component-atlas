import { GESTURES, SHORTCUTS } from '../shortcuts';

export function Help({ onClose }: { readonly onClose: () => void }) {
  return (
    <div className="help" role="dialog" aria-label="Shortcuts" onClick={onClose}>
      <div
        className="help-card"
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        <h2>Shortcuts</h2>
        <table>
          <tbody>
            {[...GESTURES, ...SHORTCUTS].map((item) => (
              <tr key={item.label}>
                <th>
                  <kbd>{item.label}</kbd>
                </th>
                <td>{item.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Label what the page shows, from the screenshot and the DOM. Leave the atom overlay off while
          labelling; use it afterwards to see where the engine disagrees.
        </p>
      </div>
    </div>
  );
}
