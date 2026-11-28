import { INTERACTIVE_ROLES, LANDMARK_ROLES, type NodeRecord } from '@component-atlas/schema';

/** Elements reachable by keyboard or editable, whatever their role says. */
function isFocusable(element: Element): boolean {
  const tabIndex = element.getAttribute('tabindex');
  if (tabIndex !== null && Number(tabIndex) >= 0) return true;
  const editable = element.getAttribute('contenteditable');
  return editable !== null && editable !== 'false';
}

/**
 * Pass 2 reads computed style only where the engine will use it: nodes whose
 * structure repeats (component candidates), landmarks and interactive elements.
 * getComputedStyle is the expensive read, so everything else goes without.
 */
export function needsStyle(node: NodeRecord, element: Element, hashRepeats: boolean): boolean {
  if (hashRepeats) return true;
  if (node.role !== null && (LANDMARK_ROLES.has(node.role) || INTERACTIVE_ROLES.has(node.role))) return true;
  return isFocusable(element);
}
