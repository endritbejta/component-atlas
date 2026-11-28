import type { HiddenKind, LeafKind } from '@component-atlas/schema';

/** Never rendered, or rendered by the browser itself: neither the element nor its subtree is recorded. */
const SKIPPED_TAGS = new Set(['script', 'style', 'link', 'meta', 'noscript', 'template', 'head']);

/**
 * Elements recorded as one leaf: their children are an implementation detail
 * (SVG paths, <source> tracks, <option>s) that would only add noise.
 */
const OPAQUE_LEAVES = new Map<string, LeafKind>([
  ['img', 'img'],
  ['svg', 'svg'],
  ['video', 'video'],
  ['canvas', 'canvas'],
  ['iframe', 'iframe'],
  ['input', 'input'],
  ['select', 'input'],
  ['textarea', 'input'],
]);

/** Form controls whose content may be what the user typed. Their text is never read. */
const FORM_CONTROLS = new Set(['input', 'select', 'textarea']);

export const isSkippedTag = (tag: string): boolean => SKIPPED_TAGS.has(tag);

/** The leaf kind of an element that is a leaf by its tag alone, else undefined. */
export const opaqueLeafKind = (tag: string): LeafKind | undefined => OPAQUE_LEAVES.get(tag);

export const isFormControl = (tag: string): boolean => FORM_CONTROLS.has(tag);

const MENU_ROLES = new Set(['menu', 'menubar']);
const DIALOG_ROLES = new Set(['dialog', 'alertdialog']);

/**
 * Overlays are components even while closed, so a hidden one is recorded and
 * flagged instead of dropped. Returns which kind of overlay `element` is, if any.
 */
export function overlayKind(element: Element, role: string | null): HiddenKind | null {
  if (element.localName === 'dialog' || (role !== null && DIALOG_ROLES.has(role))) return 'dialog';
  if (role !== null && MENU_ROLES.has(role)) return 'menu';
  if (element.hasAttribute('popover')) return 'popover';
  return null;
}
