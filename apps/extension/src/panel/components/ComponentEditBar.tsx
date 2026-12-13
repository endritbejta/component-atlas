import { useState } from 'react';
import type { InventoryComponent } from '../inventory/inventory-state';
import type { ComponentEdits } from '../overrides/use-component-edits';
import { Button } from '../ui';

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
          className="field"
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
        <Button variant="primary" type="submit" data-testid="rename-save">
          Save
        </Button>
        <Button
          onClick={() => {
            setMode('idle');
          }}
        >
          Cancel
        </Button>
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
          className="field"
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
        <Button variant="primary" type="submit" data-testid="merge-save" disabled={!source}>
          Merge
        </Button>
        <Button
          onClick={() => {
            setMode('idle');
          }}
        >
          Cancel
        </Button>
      </form>
    );
  }

  return (
    <div className="edit-bar">
      <Button
        data-testid="rename"
        onClick={() => {
          setName(component.name);
          setMode('renaming');
        }}
      >
        Rename
      </Button>
      {marks.hidden ? (
        <Button data-testid="unhide" onClick={() => void run(edits.unhide(component.id))}>
          Show again
        </Button>
      ) : (
        <Button
          data-testid="hide"
          title="Not a component: leave it out of the list and of exports"
          onClick={() => void run(edits.hide(component.id))}
        >
          Not a component
        </Button>
      )}
      <Button
        data-testid="merge"
        disabled={others.length === 0}
        onClick={() => {
          setSource('');
          setMode('merging');
        }}
      >
        Merge…
      </Button>
    </div>
  );
}
