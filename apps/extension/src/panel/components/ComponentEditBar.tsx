import { useState } from 'react';
import type { InventoryComponent } from '../inventory/inventory-state';
import type { ComponentEdits } from '../overrides/use-component-edits';

interface ComponentEditBarProps {
  entry: InventoryComponent;
  /** The other components, to merge one into this. */
  others: readonly InventoryComponent[];
  edits: ComponentEdits;
  /** Shows why an edit was refused, or clears the message with null. */
  onResult: (message: string | null) => void;
}

type Mode = 'idle' | 'renaming' | 'merging';

/** Rename, "not a component" (or back) and merge for the open component. */
export function ComponentEditBar({
  entry: { component, marks },
  others,
  edits,
  onResult,
}: ComponentEditBarProps) {
  const [mode, setMode] = useState<Mode>('idle');
  const [name, setName] = useState(component.name);
  const [source, setSource] = useState('');

  const run = async (edit: Promise<string | null>, after: Mode = 'idle') => {
    const refusal = await edit;
    onResult(refusal);
    if (refusal === null) setMode(after);
  };

  if (mode === 'renaming') {
    return (
      <form
        className="edit-bar"
        onSubmit={(event) => {
          event.preventDefault();
          void run(edits.rename(component.id, name));
        }}
      >
        <input
          className="rename-input"
          aria-label="New name"
          data-testid="rename-input"
          value={name}
          autoFocus
          onChange={(event) => {
            setName(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setMode('idle');
          }}
        />
        <button type="submit" data-testid="rename-save">
          Save
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setMode('idle');
          }}
        >
          Cancel
        </button>
      </form>
    );
  }

  if (mode === 'merging') {
    return (
      <form
        className="edit-bar"
        onSubmit={(event) => {
          event.preventDefault();
          if (source) void run(edits.merge(component.id, source));
        }}
      >
        <select
          aria-label="Component to merge into this one"
          data-testid="merge-source"
          value={source}
          onChange={(event) => {
            setSource(event.target.value);
          }}
        >
          <option value="">Merge into {component.name}…</option>
          {others.map(({ component: other }) => (
            <option key={other.id} value={other.id}>
              {other.name} ({other.instanceCount})
            </option>
          ))}
        </select>
        <button type="submit" data-testid="merge-save" disabled={!source}>
          Merge
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setMode('idle');
          }}
        >
          Cancel
        </button>
      </form>
    );
  }

  return (
    <div className="edit-bar">
      <button
        type="button"
        className="secondary"
        data-testid="rename"
        onClick={() => {
          setName(component.name);
          setMode('renaming');
        }}
      >
        Rename
      </button>
      {marks.hidden ? (
        <button
          type="button"
          className="secondary"
          data-testid="unhide"
          onClick={() => void run(edits.unhide(component.id))}
        >
          Show again
        </button>
      ) : (
        <button
          type="button"
          className="secondary"
          data-testid="hide"
          title="Not a component: leave it out of the list and of exports"
          onClick={() => void run(edits.hide(component.id))}
        >
          Not a component
        </button>
      )}
      <button
        type="button"
        className="secondary"
        data-testid="merge"
        disabled={others.length === 0}
        onClick={() => {
          setSource('');
          setMode('merging');
        }}
      >
        Merge…
      </button>
    </div>
  );
}
