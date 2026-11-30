import { MAX_NAME_LENGTH } from './config';

const PASCAL_CASE = /^[A-Z][A-Za-z0-9]*$/;

/**
 * What the user typed → a component name: `product card` → `ProductCard`,
 * `Card 2` → `Card2`. Words keep their own casing after the first letter, so
 * `ProductCard` and `productCard` stay as written. Null when nothing is left.
 */
export function toComponentName(text: string): string | null {
  const name = text
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')
    .replace(/^[0-9]+/, '');
  const capitalised = name.charAt(0).toUpperCase() + name.slice(1);
  return PASCAL_CASE.test(capitalised) && capitalised.length <= MAX_NAME_LENGTH ? capitalised : null;
}

/** `name`, or the first of `name2`, `name3`, … that is not taken. */
export function uniqueName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  for (let ordinal = 2; ; ordinal++) {
    const candidate = `${name}${ordinal}`;
    if (!taken.has(candidate)) return candidate;
  }
}
