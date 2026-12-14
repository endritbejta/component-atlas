import { describe, expect, it } from 'vitest';
import { NO_MARKS, type ComponentMarks } from './inventory';
import { listSection } from './list-section';
import { buildAnalysis, type ComponentSpec } from './testing/analysis-builder';

const componentOf = (spec: Omit<ComponentSpec, 'atoms'>) => {
  const [component] = buildAnalysis([
    { ...spec, atoms: [{ name: spec.name, instances: [1, 2] }] },
  ]).components;
  if (!component) throw new Error('no component');
  return component;
};

const block = componentOf({ name: 'Block', band: 'medium', nameStrength: 'fallback' });

describe('listSection', () => {
  it('collapses a Medium component named from its structure alone', () => {
    expect(listSection(block, NO_MARKS)).toBe('unnamed');
  });

  it('lists a High component in the main list, however it was named', () => {
    expect(
      listSection(componentOf({ name: 'Block', band: 'high', nameStrength: 'fallback' }), NO_MARKS),
    ).toBe('main');
  });

  it('lists a Medium component whose name has evidence, strong or weak, in the main list', () => {
    for (const nameStrength of ['strong', 'weak'] as const) {
      expect(listSection(componentOf({ name: 'Card', band: 'medium', nameStrength }), NO_MARKS)).toBe('main');
    }
  });

  it('moves a component the user edited to the main list: they have judged it', () => {
    const edits: Partial<ComponentMarks>[] = [
      { renamedFrom: 'Block' },
      { mergedFrom: ['Block2'] },
      { splitFrom: 'Card' },
      { splitInto: ['BlockSplit'] },
    ];
    for (const edit of edits) expect(listSection(block, { ...NO_MARKS, ...edit })).toBe('main');
  });
});
