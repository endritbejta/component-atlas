import {
  COMPONENT_CATEGORIES,
  type ComponentCategory,
  type LabelledComponent,
} from '@component-atlas/schema';
import { useState } from 'react';
import { Dialog } from '../components/Dialog';

/** Asks for one line of text, such as a name; Enter submits. */
export function PromptDialog(props: {
  readonly title: string;
  readonly label: string;
  readonly initial: string;
  readonly hint?: string;
  readonly onSubmit: (value: string) => void;
  readonly onClose: () => void;
}) {
  const [value, setValue] = useState(props.initial);
  return (
    <Dialog title={props.title} onClose={props.onClose}>
      <form
        className="dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (value.trim() !== '') props.onSubmit(value.trim());
        }}
      >
        <label>
          {props.label}
          <input
            aria-label={props.label}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
            }}
            onFocus={(event) => {
              event.target.select();
            }}
          />
        </label>
        {props.hint && <p className="hint">{props.hint}</p>}
        <button type="submit">OK</button>
      </form>
    </Dialog>
  );
}

/** Picks the component to merge into, filtered as you type; ↑ ↓ move, Enter merges. */
export function MergeDialog(props: {
  readonly from: LabelledComponent;
  readonly components: readonly LabelledComponent[];
  readonly onMerge: (into: string) => void;
  readonly onClose: () => void;
}) {
  const [filter, setFilter] = useState('');
  const [cursor, setCursor] = useState(0);
  const options = props.components.filter(
    (component) =>
      component.id !== props.from.id && component.name.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const chosen = options[Math.min(cursor, options.length - 1)];
  return (
    <Dialog title={`Merge ${props.from.name} into…`} onClose={props.onClose}>
      <input
        aria-label="Filter components"
        role="combobox"
        aria-expanded="true"
        aria-controls="merge-options"
        aria-activedescendant={chosen ? `merge-${chosen.id}` : undefined}
        value={filter}
        onChange={(event) => {
          setFilter(event.target.value);
          setCursor(0);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') setCursor((c) => Math.min(c + 1, options.length - 1));
          else if (event.key === 'ArrowUp') setCursor((c) => Math.max(c - 1, 0));
          else if (event.key === 'Enter' && chosen) props.onMerge(chosen.id);
          else return;
          event.preventDefault();
        }}
      />
      <ul id="merge-options" role="listbox" aria-label="Components" className="options">
        {options.map((component) => (
          <li
            key={component.id}
            id={`merge-${component.id}`}
            role="option"
            aria-selected={component === chosen}
            onClick={() => {
              props.onMerge(component.id);
            }}
          >
            {component.name} <span className="count">×{component.instances.length}</span>
          </li>
        ))}
      </ul>
      <p className="hint">
        {props.from.name}&rsquo;s {props.from.instances.length} instances join the chosen component, and{' '}
        {props.from.name} goes. Undo with ⌘Z.
      </p>
    </Dialog>
  );
}

export interface NewComponent {
  readonly name: string;
  readonly category: ComponentCategory;
  /** Empty: start empty and click the boxes in. */
  readonly selector: string;
}

/** A component the draft missed: by a `pnpm atlas select` selector, or empty to click its boxes in. */
export function AddDialog(props: {
  readonly onAdd: (component: NewComponent) => void;
  readonly onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ComponentCategory>('control');
  const [selector, setSelector] = useState('');
  return (
    <Dialog title="Add a missing component" onClose={props.onClose}>
      <form
        className="dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() !== '') props.onAdd({ name: name.trim(), category, selector: selector.trim() });
        }}
      >
        <label>
          Name
          <input
            aria-label="Name"
            value={name}
            placeholder="PascalCase, e.g. TagChip"
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </label>
        <label>
          Category
          <select
            aria-label="Category"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value as ComponentCategory);
            }}
          >
            {COMPONENT_CATEGORIES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
        <label>
          Selector
          <input
            aria-label="Selector"
            value={selector}
            placeholder="optional, e.g. a.tag (as for pnpm atlas select)"
            onChange={(event) => {
              setSelector(event.target.value);
            }}
          />
        </label>
        <p className="hint">
          With a selector, add-component&rsquo;s rules apply: nothing already labelled, nothing hidden, empty
          or off the page. Without one, the component starts empty: click its boxes in.
        </p>
        <button type="submit">Add</button>
      </form>
    </Dialog>
  );
}
