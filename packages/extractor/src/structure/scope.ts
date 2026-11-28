/**
 * Style-scope ids that frameworks stamp on every element a component renders.
 * Elements sharing one came from the same component source, which is a strong
 * clustering signal. The ids are kept whole (`data-v-7ba5bd90`) so the engine
 * can tell the frameworks apart.
 */

/** Vue SFC scoped styles and Angular emulated encapsulation put the id in the attribute name. */
const SCOPE_ATTRIBUTE = /^(?:data-v-[0-9a-f]{6,}|_ngcontent-[\w-]+|_nghost-[\w-]+)$/;
/** Svelte and styled-components put it in a class. */
const SCOPE_CLASS = /^(?:svelte-[0-9a-z]{4,}|sc-[A-Za-z0-9]{4,})$/;

/** The element's style-scope ids, sorted and de-duplicated so the output is stable. */
export function extractScopeIds(element: Element): string[] {
  const ids = new Set<string>();
  for (const name of element.getAttributeNames()) {
    if (SCOPE_ATTRIBUTE.test(name)) ids.add(name);
  }
  for (const name of element.classList) {
    if (SCOPE_CLASS.test(name)) ids.add(name);
  }
  return [...ids].sort();
}
