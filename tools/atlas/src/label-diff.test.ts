import type { LabelledComponent, PageLabels } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { diffLabels, isAdditive } from './label-diff';

const component = (id: string, instances: number[], extra: Partial<LabelledComponent> = {}) => ({
  id,
  name: id,
  synonyms: [],
  category: 'card' as const,
  instances,
  notes: `Draft: .${id}`,
  ...extra,
});

function page(components: LabelledComponent[], extra: Partial<PageLabels> = {}): PageLabels {
  return {
    labelsVersion: 1,
    snapshot: { sha256: 'a'.repeat(64), nodeCount: 100, extractorVersion: '0.1.0' },
    status: 'draft',
    reviewedBy: null,
    components,
    notes: 'Page notes.',
    ...extra,
  };
}

const base = page([component('card', [1, 5]), component('button', [3])]);

describe('diffLabels', () => {
  it('treats a page without base labels as all additions', () => {
    expect(diffLabels(null, base)).toEqual({ added: ['card', 'button'], grown: [], violations: [] });
  });

  it('accepts new components, more instances and extended notes', () => {
    const current = page(
      [
        component('card', [1, 5]),
        component('button', [3, 7, 9], { notes: 'Draft: .button Added: .card button' }),
        component('table-row', [20, 21]),
      ],
      { notes: 'Page notes. Task 17 added table rows.' },
    );
    const diff = diffLabels(base, current);
    expect(diff).toEqual({ added: ['table-row'], grown: [{ id: 'button', instances: 2 }], violations: [] });
    expect(isAdditive(diff)).toBe(true);
  });

  it('flags every kind of change that is not an addition', () => {
    const current = page([component('card', [1], { name: 'Tile', notes: 'rewritten' })], {
      status: 'reviewed',
      reviewedBy: 'someone',
      notes: 'New notes.',
    });
    const diff = diffLabels(base, current);
    expect(diff.violations.map(({ kind, component: id }) => [kind, id])).toEqual([
      ['changed-page', null],
      ['changed-page', null],
      ['changed-page', null],
      ['changed-component', 'card'],
      ['removed-instance', 'card'],
      ['rewritten-notes', 'card'],
      ['removed-component', 'button'],
    ]);
    expect(isAdditive(diff)).toBe(false);
  });

  it('counts a renamed id as a removal, not an addition only', () => {
    const current = page([component('card', [1, 5]), component('cta-button', [3])]);
    const diff = diffLabels(base, current);
    expect(diff.added).toEqual(['cta-button']);
    expect(diff.violations.map((v) => v.kind)).toEqual(['removed-component']);
  });
});
