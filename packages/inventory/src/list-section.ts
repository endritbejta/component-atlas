import type { Component } from '@component-atlas/schema';
import { isEdited, type ComponentMarks } from './inventory';

/**
 * Where the panel lists a component by default: the main list, or the
 * collapsed "Unnamed shapes" group under it. This is the one definition
 * of the panel's default view; the eval's corrections estimate calls it
 * too, so the metric counts exactly what a tester sees.
 */
export const LIST_SECTIONS = ['main', 'unnamed'] as const;
export type ListSection = (typeof LIST_SECTIONS)[number];

/** What `listSection` reads of a component: its band and how its name was found. */
export type SectionedComponent = Pick<Component, 'confidence' | 'nameEvidence'>;

/**
 * A component goes to "Unnamed shapes" when the engine is unsure on two counts:
 * - it is below High;
 * - its name is a structural fallback (`Block`, `LargeBlock`, `ListItem`),
 *   because nothing on the page says what it is.
 * The engine found a repeated shape but cannot say what it is for. On the
 * tuning pages (engine 0.11.0) such components were 30 that no label
 * covers against 12 that one does: mostly layout blocks and mock-up pieces.
 * The other Medium components were 59 against 106.
 *
 * Nothing is removed. The group is listed, counted and searchable, and the
 * components stay in the exports. Once a user edits a component (renames
 * it, merges into it, splits it), they have judged it, so it moves to the
 * main list.
 */
export function listSection(component: SectionedComponent, marks: ComponentMarks): ListSection {
  if (isEdited(marks)) return 'main';
  return component.confidence.band !== 'high' && component.nameEvidence.strength === 'fallback'
    ? 'unnamed'
    : 'main';
}
