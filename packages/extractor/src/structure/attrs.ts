import { KEPT_ATTRIBUTES, type NodeRecord } from '@component-atlas/schema';
import { MAX_ATTRIBUTE_LENGTH } from '../config';

/**
 * The few attributes the engine uses (KEPT_ATTRIBUTES), verbatim but length-capped.
 * Password fields keep only their `type`: nothing that could identify the
 * account or the field leaves the page.
 */
export function pickAttributes(element: Element): NodeRecord['attrs'] {
  const attrs: NodeRecord['attrs'] = {};
  const isPassword =
    element.localName === 'input' && element.getAttribute('type')?.toLowerCase() === 'password';
  for (const name of KEPT_ATTRIBUTES) {
    if (isPassword && name !== 'type') continue;
    const value = element.getAttribute(name);
    if (value !== null) attrs[name] = value.slice(0, MAX_ATTRIBUTE_LENGTH);
  }
  return attrs;
}
