import type { HelpEntry, Shortcut } from '../shortcuts';

/**
 * The review's keys. Each step has its own table, so a key means one thing
 * where it is pressed, and the help panel lists exactly what works there.
 * Letters follow the editor's where the action is the same (R rename, C
 * category, N new, Del delete, ⇧R mark reviewed).
 */

export type OverviewCommand = 'next' | 'previous' | 'open' | 'help' | 'escape';

export const OVERVIEW_SHORTCUTS: readonly Shortcut<OverviewCommand>[] = [
  { command: 'next', key: 'j', label: 'J', description: 'Next page' },
  { command: 'next', key: 'ArrowDown', label: '↓', description: 'Next page' },
  { command: 'previous', key: 'k', label: 'K', description: 'Previous page' },
  { command: 'previous', key: 'ArrowUp', label: '↑', description: 'Previous page' },
  { command: 'open', key: 'Enter', label: 'Enter', description: 'Review the page' },
  { command: 'help', key: '?', label: '?', description: 'Show or hide this help' },
  { command: 'escape', key: 'Escape', label: 'Esc', description: 'Close help' },
];

export type LabelStepCommand =
  | 'next'
  | 'previous'
  | 'nextPage'
  | 'previousPage'
  | 'nextInstance'
  | 'previousInstance'
  | 'select'
  | 'done'
  | 'reopen'
  | 'rename'
  | 'synonyms'
  | 'nextCategory'
  | 'previousCategory'
  | 'merge'
  | 'split'
  | 'add'
  | 'delete'
  | 'note'
  | 'undo'
  | 'redo'
  | 'markReviewed'
  | 'names'
  | 'overview'
  | 'help'
  | 'escape';

export const LABEL_STEP_SHORTCUTS: readonly Shortcut<LabelStepCommand>[] = [
  { command: 'next', key: 'j', label: 'J', description: 'Next entry in the queue' },
  { command: 'previous', key: 'k', label: 'K', description: 'Previous entry' },
  { command: 'nextPage', key: 'J', label: '⇧J', description: 'Next page' },
  { command: 'previousPage', key: 'K', label: '⇧K', description: 'Previous page' },
  { command: 'nextInstance', key: 'ArrowRight', label: '→', description: 'Next instance (scrolls to it)' },
  { command: 'previousInstance', key: 'ArrowLeft', label: '←', description: 'Previous instance' },
  { command: 'select', key: 'x', label: 'X', description: 'Pick the instance under the cursor, for a split' },
  {
    command: 'done',
    key: 'Enter',
    label: 'Enter',
    description:
      'Done: accept the component, or settle the item (kept, or changed if you edited), then go on',
  },
  { command: 'reopen', key: 'o', label: 'O', description: 'Reopen a done entry' },
  { command: 'rename', key: 'r', label: 'R', description: 'Rename the component' },
  { command: 'synonyms', key: 'y', label: 'Y', description: 'Edit the accepted synonyms' },
  { command: 'nextCategory', key: 'c', label: 'C', description: 'Next category' },
  { command: 'previousCategory', key: 'C', label: '⇧C', description: 'Previous category' },
  { command: 'merge', key: 'm', label: 'M', description: 'Merge the component into another' },
  { command: 'split', key: 's', label: 'S', description: 'Split the picked instances into a new component' },
  { command: 'add', key: 'n', label: 'N', description: 'Add a missing component (boxes or a selector)' },
  { command: 'delete', key: 'Delete', label: 'Del', description: 'Delete the component' },
  { command: 'note', key: 'e', label: 'E', description: "Write a note on the item's decision" },
  { command: 'undo', key: 'z', mod: true, label: '⌘Z', description: 'Undo' },
  { command: 'redo', key: 'z', mod: true, shift: true, label: '⇧⌘Z', description: 'Redo' },
  { command: 'markReviewed', key: 'R', label: '⇧R', description: 'Mark the page reviewed' },
  { command: 'names', key: 'v', label: 'V', description: 'Name verdicts (after the page is reviewed)' },
  { command: 'overview', key: 'g', label: 'G', description: 'Back to the page list' },
  { command: 'help', key: '?', label: '?', description: 'Show or hide this help' },
  { command: 'escape', key: 'Escape', label: 'Esc', description: 'Close a dialog, leave a field' },
];

export const LABEL_STEP_GESTURES: readonly HelpEntry[] = [
  { label: '1–9', description: "Pick which of an item's components the edit keys act on" },
  { label: 'Click', description: 'Add the box under the pointer to the component, or remove it' },
  { label: '⇧ drag', description: 'Add every box in the area like the last-clicked one' },
];

export type NameStepCommand =
  | 'next'
  | 'previous'
  | 'nextInstance'
  | 'previousInstance'
  | 'accept'
  | 'wrongName'
  | 'notComponent'
  | 'clear'
  | 'addToLabels'
  | 'undo'
  | 'redo'
  | 'labels'
  | 'overview'
  | 'help'
  | 'escape';

export const NAME_STEP_SHORTCUTS: readonly Shortcut<NameStepCommand>[] = [
  { command: 'next', key: 'j', label: 'J', description: 'Next component' },
  { command: 'previous', key: 'k', label: 'K', description: 'Previous component' },
  { command: 'nextInstance', key: 'ArrowRight', label: '→', description: 'Next instance' },
  { command: 'previousInstance', key: 'ArrowLeft', label: '←', description: 'Previous instance' },
  { command: 'accept', key: '1', label: '1', description: 'A real component, and the name is acceptable' },
  {
    command: 'wrongName',
    key: '2',
    label: '2',
    description: 'A real component with a wrong name: type the right one',
  },
  { command: 'notComponent', key: '3', label: '3', description: 'Not a component' },
  { command: 'clear', key: '0', label: '0', description: 'Clear the verdict' },
  { command: 'addToLabels', key: 'l', label: 'L', description: 'Add the real component to the labels' },
  { command: 'undo', key: 'z', mod: true, label: '⌘Z', description: 'Undo' },
  { command: 'redo', key: 'z', mod: true, shift: true, label: '⇧⌘Z', description: 'Redo' },
  { command: 'labels', key: 'b', label: 'B', description: 'Back to the label review' },
  { command: 'overview', key: 'g', label: 'G', description: 'Back to the page list' },
  { command: 'help', key: '?', label: '?', description: 'Show or hide this help' },
  { command: 'escape', key: 'Escape', label: 'Esc', description: 'Close a dialog, leave a field' },
];

/** Undo, redo and escape work inside a text field too. */
export const WHILE_TYPING = ['undo', 'redo', 'escape'] as const;
