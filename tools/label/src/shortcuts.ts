/**
 * Keyboard shortcuts: one table per view drives both the handler and the help
 * panel, so they cannot drift apart. Keys are `KeyboardEvent.key` values,
 * which already tell `c` from `C` (Shift); `mod` means ⌘ on macOS and Ctrl
 * elsewhere, and with `mod` the key compares case-blind and `shift` says
 * whether Shift is held (⇧⌘Z reports `z` on some layouts and `Z` on others).
 */
export interface Shortcut<C extends string = Command> {
  readonly command: C;
  readonly key: string;
  readonly mod?: boolean;
  readonly shift?: boolean;
  /** As shown in the help panel. */
  readonly label: string;
  readonly description: string;
}

/** A mouse gesture or key listed in the help panel without a command of its own. */
export interface HelpEntry {
  readonly label: string;
  readonly description: string;
}

export function commandIn<C extends string>(table: readonly Shortcut<C>[], event: KeyboardEvent): C | null {
  const mod = event.metaKey || event.ctrlKey;
  const shortcut = table.find((s) =>
    (s.mod ?? false) !== mod
      ? false
      : mod
        ? s.key.toLowerCase() === event.key.toLowerCase() && (s.shift ?? false) === event.shiftKey
        : s.key === event.key,
  );
  return shortcut?.command ?? null;
}
export type Command =
  | 'newComponent'
  | 'rename'
  | 'nextCategory'
  | 'previousCategory'
  | 'deleteComponent'
  | 'nextComponent'
  | 'previousComponent'
  | 'widen'
  | 'narrow'
  | 'toggleHovered'
  | 'removeHovered'
  | 'toggleAtoms'
  | 'goToNode'
  | 'undo'
  | 'redo'
  | 'save'
  | 'markReviewed'
  | 'help'
  | 'escape';

export const SHORTCUTS: readonly Shortcut[] = [
  { command: 'newComponent', key: 'n', label: 'N', description: 'New component (becomes active)' },
  { command: 'rename', key: 'r', label: 'R', description: 'Rename the active component' },
  { command: 'nextCategory', key: 'c', label: 'C', description: 'Next category for the active component' },
  { command: 'previousCategory', key: 'C', label: '⇧C', description: 'Previous category' },
  { command: 'nextComponent', key: 'j', label: 'J', description: 'Next component' },
  { command: 'previousComponent', key: 'k', label: 'K', description: 'Previous component' },
  { command: 'widen', key: '[', label: '[', description: 'Widen the hovered box to its parent' },
  { command: 'narrow', key: ']', label: ']', description: 'Narrow the hovered box to its child' },
  {
    command: 'toggleHovered',
    key: ' ',
    label: 'Space',
    description: 'Add or remove the hovered box (same as click)',
  },
  {
    command: 'removeHovered',
    key: 'x',
    label: 'X',
    description: 'Remove the hovered box from its component',
  },
  { command: 'deleteComponent', key: 'Delete', label: 'Del', description: 'Delete the active component' },
  {
    command: 'toggleAtoms',
    key: 'a',
    label: 'A',
    description: "Show or hide the engine's atoms (off by default)",
  },
  { command: 'goToNode', key: 'g', label: 'G', description: 'Go to a node by index' },
  { command: 'undo', key: 'z', mod: true, label: '⌘Z', description: 'Undo' },
  { command: 'redo', key: 'z', mod: true, shift: true, label: '⇧⌘Z', description: 'Redo' },
  { command: 'save', key: 's', mod: true, label: '⌘S', description: 'Save labels.json' },
  { command: 'markReviewed', key: 'R', label: '⇧R', description: 'Mark the page reviewed and save' },
  { command: 'help', key: '?', label: '?', description: 'Show or hide this help' },
  { command: 'escape', key: 'Escape', label: 'Esc', description: 'Close help, clear the anchor' },
];

/** Mouse gestures, listed with the shortcuts. */
export const GESTURES: readonly HelpEntry[] = [
  { label: 'Click', description: 'Add the hovered box to the active component, or remove it' },
  {
    label: '⇧ drag',
    description: 'Add every box in the area like the last-clicked box (or the outermost boxes)',
  },
  { label: '⌥⇧ drag', description: 'Remove every such box from its component' },
];

export function commandFor(event: KeyboardEvent): Command | null {
  const command = commandIn(SHORTCUTS, event);
  if (command) return command;
  if (event.key === 'Backspace' && !(event.metaKey || event.ctrlKey)) return 'deleteComponent';
  return null;
}
