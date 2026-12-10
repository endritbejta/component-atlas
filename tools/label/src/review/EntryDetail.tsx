import {
  COMPONENT_CATEGORIES,
  type ComponentCategory,
  type ItemDecision,
  type LabelledComponent,
} from '@component-atlas/schema';
import { useEffect, useRef } from 'react';
import type { QueueEntry } from '../../shared/review-queue';

/** Focus requests from the keyboard: each bump focuses its field once. */
export interface FocusRequests {
  readonly rename: number;
  readonly synonyms: number;
  readonly note: number;
}

export interface EntryActions {
  readonly onPick: (index: number) => void;
  readonly onRename: (id: string, name: string) => void;
  readonly onSynonyms: (id: string, synonyms: readonly string[]) => void;
  readonly onCategory: (id: string, category: ComponentCategory) => void;
  readonly onNote: (note: string) => void;
  readonly onDone: () => void;
  readonly onReopen: () => void;
  readonly onMerge: () => void;
  readonly onSplit: () => void;
  readonly onAdd: () => void;
  readonly onDelete: () => void;
}

export interface EntryDetailProps {
  readonly entry: QueueEntry;
  /** The components the entry is about, as they are now. */
  readonly components: readonly LabelledComponent[];
  /** Which of them the edit keys act on. */
  readonly active: LabelledComponent | null;
  readonly done: boolean;
  readonly decision: ItemDecision | undefined;
  readonly note: string;
  readonly picked: number;
  readonly focus: FocusRequests;
  readonly actions: EntryActions;
}

/** The entry under review: the question (for an item), the component's fields, and every action with its key. */
export function EntryDetail(props: EntryDetailProps) {
  const { entry, components, active, done, decision, note, picked, focus, actions } = props;
  const nameInput = useRef<HTMLInputElement>(null);
  const synonymsInput = useRef<HTMLInputElement>(null);
  const noteInput = useRef<HTMLTextAreaElement>(null);
  useFocusOn(focus.rename, nameInput);
  useFocusOn(focus.synonyms, synonymsInput);
  useFocusOn(focus.note, noteInput);

  return (
    <section className="entry" aria-label="Entry under review" data-testid="entry">
      {entry.kind === 'item' && (
        <>
          <h2>
            <span className={`kind ${entry.item.kind}`}>{entry.item.kind}</span> {entry.item.source}
            {entry.item.impact !== undefined && (
              <span className="impact"> · {entry.item.impact.toFixed(3)} of the page&rsquo;s B-cubed</span>
            )}
          </h2>
          <p className="question">{entry.item.question}</p>
          <p className="why">{entry.item.why}</p>
          {entry.item.selector && (
            <p className="hint">
              Outlined from the DOM: <code>{entry.item.selector}</code>
            </p>
          )}
          {components.length > 1 && (
            <div className="picker" role="radiogroup" aria-label="Component the keys act on">
              {components.map((component, index) => (
                <button
                  key={component.id}
                  type="button"
                  role="radio"
                  aria-checked={component === active}
                  onClick={() => {
                    actions.onPick(index);
                  }}
                >
                  <kbd>{index + 1}</kbd> {component.name} ×{component.instances.length}
                </button>
              ))}
            </div>
          )}
          {components.length === 0 && entry.item.components.length > 0 && (
            <p className="hint">The components this item names are gone (renamed, merged or deleted).</p>
          )}
        </>
      )}

      {active && (
        <div className="fields" key={active.id}>
          <label>
            Name <kbd>R</kbd>
            <input
              ref={nameInput}
              aria-label="Component name"
              defaultValue={active.name}
              key={`name-${active.name}`}
              onBlur={(event) => {
                if (event.target.value.trim() !== active.name)
                  actions.onRename(active.id, event.target.value);
              }}
              onKeyDown={blurOnEnter}
            />
          </label>
          <label>
            Category <kbd>C</kbd>
            <select
              aria-label="Category"
              value={active.category}
              onChange={(event) => {
                actions.onCategory(active.id, event.target.value as ComponentCategory);
              }}
            >
              {COMPONENT_CATEGORIES.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </label>
          <label>
            Synonyms <kbd>Y</kbd>
            <input
              ref={synonymsInput}
              aria-label="Synonyms"
              placeholder="other accepted names, comma-separated"
              defaultValue={active.synonyms.join(', ')}
              key={`synonyms-${active.synonyms.join()}`}
              onBlur={(event) => {
                const next = event.target.value.split(',');
                if (next.map((s) => s.trim()).join() !== active.synonyms.join())
                  actions.onSynonyms(active.id, next);
              }}
              onKeyDown={blurOnEnter}
            />
          </label>
          <p className="count">
            {active.instances.length} instances · id {active.id}
          </p>
          {active.notes && <p className="notes">{active.notes}</p>}
        </div>
      )}

      {entry.kind === 'item' && (
        <label className="note">
          Note <kbd>E</kbd>
          <textarea
            ref={noteInput}
            aria-label="Note"
            placeholder="Why you decided as you did (optional)"
            value={note}
            onChange={(event) => {
              actions.onNote(event.target.value);
            }}
          />
        </label>
      )}

      <p className="decision" data-testid="decision">
        {entry.kind === 'item'
          ? decision
            ? `Settled: ${decision.outcome}${decision.note ? ` (“${decision.note}”)` : ''}`
            : 'Open'
          : done
            ? 'Accepted'
            : 'Open'}
      </p>

      <div className="actions">
        {done ? (
          <button type="button" onClick={actions.onReopen}>
            Reopen <kbd>O</kbd>
          </button>
        ) : (
          <button type="button" className="primary" onClick={actions.onDone}>
            {entry.kind === 'item' ? 'Settle' : 'Accept'} <kbd>Enter</kbd>
          </button>
        )}
        <button type="button" onClick={actions.onMerge} disabled={!active}>
          Merge <kbd>M</kbd>
        </button>
        <button type="button" onClick={actions.onSplit} disabled={!active || picked === 0}>
          Split {picked > 0 ? picked : ''} <kbd>S</kbd>
        </button>
        <button type="button" onClick={actions.onAdd}>
          Add missing <kbd>N</kbd>
        </button>
        <button type="button" onClick={actions.onDelete} disabled={!active}>
          Delete <kbd>Del</kbd>
        </button>
      </div>
    </section>
  );
}

function useFocusOn(
  request: number,
  ref: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>,
): void {
  useEffect(() => {
    if (request === 0) return;
    ref.current?.focus();
    if (ref.current instanceof HTMLInputElement) ref.current.select();
  }, [request, ref]);
}

const blurOnEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    event.currentTarget.blur();
  }
};
