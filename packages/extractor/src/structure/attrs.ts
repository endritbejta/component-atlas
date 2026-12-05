import {
  KEPT_ATTRIBUTES,
  TEXT_ATTRIBUTES,
  TEXT_SAMPLE_MAX_LENGTH,
  type KeptAttribute,
  type NodeRecord,
} from '@component-atlas/schema';
import { MAX_ATTRIBUTE_LENGTH } from '../config';
import { normaliseWhitespace } from './text';

const TEXT_ATTRIBUTE_SET: ReadonlySet<KeptAttribute> = new Set(TEXT_ATTRIBUTES);

/**
 * The few attributes the engine uses (KEPT_ATTRIBUTES), verbatim but length-capped.
 * Password fields keep only their `type`: nothing that could identify the
 * account or the field leaves the page. Text attributes (`alt`, `title`) are
 * page text, so they follow the text sample's rules: collapsed, cut to its
 * length, and dropped when the scan redacts text.
 */
export function pickAttributes(element: Element, redactText: boolean): NodeRecord['attrs'] {
  const attrs: NodeRecord['attrs'] = {};
  const isPassword =
    element.localName === 'input' && element.getAttribute('type')?.toLowerCase() === 'password';
  for (const name of KEPT_ATTRIBUTES) {
    if (isPassword && name !== 'type') continue;
    const value = element.getAttribute(name);
    if (value === null) continue;
    if (!TEXT_ATTRIBUTE_SET.has(name)) {
      attrs[name] = value.slice(0, MAX_ATTRIBUTE_LENGTH);
      continue;
    }
    const text = normaliseWhitespace(value);
    // An empty alt marks an image as decoration: nothing to read, so nothing to keep.
    if (!redactText && text.length > 0) attrs[name] = text.slice(0, TEXT_SAMPLE_MAX_LENGTH);
  }
  return attrs;
}
