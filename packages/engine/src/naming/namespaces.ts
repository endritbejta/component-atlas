import { NAMESPACE_MAX_LENGTH, NAMESPACE_MIN_TOKENS } from '../config';
import { splitWords } from './identifier';
import { VOCABULARY } from './vocabulary';

/**
 * Design-system namespaces: the short prefix a library or site stamps on
 * every class it ships (`va-card`, `npr-footer-item`, `hds-link`). It says
 * whose component this is, never what it is, so a name built from the
 * token reads better without it: `va-timeline-item` names a TimelineItem.
 *
 * A word is a namespace when it is short (NAMESPACE_MAX_LENGTH), starts at
 * least NAMESPACE_MIN_TOKENS distinct tokens, is never a token on its own,
 * never appears after the first word, and is not a component word itself
 * (`nav-item`, `nav-link` keep their `nav`).
 */
export function namespacePrefixes(tokens: Iterable<string>): ReadonlySet<string> {
  const firstOf = new Map<string, Set<string>>();
  const disqualified = new Set<string>();
  for (const token of new Set(tokens)) {
    const words = splitWords(token);
    const [first, ...rest] = words;
    if (first === undefined) continue;
    if (rest.length === 0) disqualified.add(first);
    else {
      const set = firstOf.get(first) ?? new Set<string>();
      set.add(token);
      firstOf.set(first, set);
    }
    for (const word of rest) disqualified.add(word);
  }
  const namespaces = new Set<string>();
  for (const [word, set] of firstOf) {
    const namespace =
      word.length <= NAMESPACE_MAX_LENGTH &&
      set.size >= NAMESPACE_MIN_TOKENS &&
      !disqualified.has(word) &&
      !VOCABULARY.has(word);
    if (namespace) namespaces.add(word);
  }
  return namespaces;
}

/** The token without its namespace prefix (`va-card` → `card`); unchanged when it has none. */
export function stripNamespace(token: string, namespaces: ReadonlySet<string>): string {
  const [first] = splitWords(token);
  if (first === undefined || !namespaces.has(first)) return token;
  const rest = token.replace(/^[^a-z0-9]*[a-z0-9]+[^a-z0-9]+/i, '');
  return rest.length > 0 && rest !== token ? rest : token;
}
