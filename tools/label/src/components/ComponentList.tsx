import { COMPONENT_CATEGORIES, type ComponentCategory, type PageLabels } from '@component-atlas/schema';
import { useEffect, useRef } from 'react';
import { componentColour } from '../colours';
import type { LabelsAction } from '../../shared/labels-reducer';

export interface ComponentListProps {
  readonly labels: PageLabels;
  readonly activeId: string | null;
  /** Bumped by the rename shortcut to focus the active component's name. */
  readonly renameRequest: number;
  readonly onSelect: (id: string) => void;
  /** Renaming re-derives the id, so the editor, which tracks the active id, handles it. */
  readonly onRename: (id: string, name: string) => void;
  readonly dispatch: (action: LabelsAction) => void;
}

/** The page's components: pick the active one, rename, recategorise, edit synonyms, delete. */
export function ComponentList({
  labels,
  activeId,
  renameRequest,
  onSelect,
  onRename,
  dispatch,
}: ComponentListProps) {
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (renameRequest > 0) {
      nameInput.current?.focus();
      nameInput.current?.select();
    }
  }, [renameRequest]);

  if (labels.components.length === 0) {
    return <p className="hint">No components yet. Press N, or click a box to start one.</p>;
  }

  return (
    <ol className="components" aria-label="Components">
      {labels.components.map((component, index) => {
        const active = component.id === activeId;
        return (
          <li
            key={component.id}
            className={active ? 'active' : undefined}
            data-testid={`component-${component.id}`}
            onClick={() => {
              onSelect(component.id);
            }}
          >
            <div className="component-row">
              <span className="swatch" style={{ background: componentColour(index) }} />
              <span className="index">{index < 9 ? index + 1 : ''}</span>
              {active ? (
                <input
                  ref={nameInput}
                  className="name-input"
                  aria-label="Component name"
                  defaultValue={component.name}
                  key={`${component.id}-${component.name}`}
                  onBlur={(event) => {
                    onRename(component.id, event.target.value);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
                  }}
                />
              ) : (
                <span className="name">{component.name}</span>
              )}
              <span className="count">×{component.instances.length}</span>
            </div>
            {active && (
              <div className="component-details">
                <label>
                  Category
                  <select
                    aria-label="Category"
                    value={component.category}
                    onChange={(event) => {
                      dispatch({
                        type: 'setCategory',
                        id: component.id,
                        category: event.target.value as ComponentCategory,
                      });
                    }}
                  >
                    {COMPONENT_CATEGORIES.map((category) => (
                      <option key={category}>{category}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Synonyms
                  <input
                    aria-label="Synonyms"
                    placeholder="comma-separated"
                    defaultValue={component.synonyms.join(', ')}
                    key={`${component.id}-synonyms-${component.synonyms.join()}`}
                    onBlur={(event) => {
                      dispatch({
                        type: 'setSynonyms',
                        id: component.id,
                        synonyms: event.target.value.split(','),
                      });
                    }}
                  />
                </label>
                <span className="id">id {component.id}</span>
                {component.notes && <p className="notes">{component.notes}</p>}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
