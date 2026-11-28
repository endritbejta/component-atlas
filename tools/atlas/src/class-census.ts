import { CLASS_RULES, classifyClass, type ClassKind } from '@component-atlas/engine';
import type { Snapshot } from '@component-atlas/schema';

/**
 * How the class normaliser reads every distinct class name in a set of
 * snapshots. This is the tuning loop for the generated-hash detector and the
 * utility rule: skim `generated` for real words (false positives) and
 * `human` for hashes and utilities that slipped through (false negatives).
 */
export interface ClassCensus {
  /** Distinct class names per kind, most frequent first, then by name. */
  readonly byKind: ReadonlyMap<ClassKind, readonly { name: string; uses: number; pages: number }[]>;
  readonly distinct: number;
}

export function classCensus(snapshots: readonly Snapshot[]): ClassCensus {
  const uses = new Map<string, number>();
  const pages = new Map<string, number>();
  for (const snapshot of snapshots) {
    const seen = new Set<string>();
    for (const node of snapshot.nodes) {
      for (const name of node.classes) {
        uses.set(name, (uses.get(name) ?? 0) + 1);
        seen.add(name);
      }
    }
    for (const name of seen) pages.set(name, (pages.get(name) ?? 0) + 1);
  }

  const byKind = new Map<ClassKind, { name: string; uses: number; pages: number }[]>(
    CLASS_RULES.map((rule) => [rule.kind, []]),
  );
  for (const [name, count] of uses) {
    byKind.get(classifyClass(name).kind)?.push({ name, uses: count, pages: pages.get(name) ?? 0 });
  }
  for (const entries of byKind.values()) {
    entries.sort((a, b) => b.uses - a.uses || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }
  return { byKind, distinct: uses.size };
}

export function formatClassCensus(census: ClassCensus, top: number): string {
  const lines = [`${census.distinct} distinct class names`];
  for (const [kind, entries] of census.byKind) {
    lines.push('', `${kind}: ${entries.length}`);
    const shown = entries.slice(0, top).map((e) => `${e.name}${e.uses > 1 ? ` ×${e.uses}` : ''}`);
    if (shown.length > 0) lines.push(`  ${shown.join('  ')}${entries.length > top ? '  …' : ''}`);
  }
  return lines.join('\n') + '\n';
}
