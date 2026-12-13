import { pageAnalysisSchema } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { analyzeSnapshot } from './analyze';
import { EngineError } from './errors';
import { buildSnapshot, el, times } from './testing/snapshot-builder';

const card = (title: string) =>
  el(
    'li',
    { role: 'listitem', classes: ['col-sm-4'] },
    el(
      'article',
      {
        role: 'article',
        classes: ['product-tile', `sku-${title.length}`],
        style: { borderRadius: '5-12', boxShadow: true },
      },
      el('img', { role: 'img', attrs: { 'aria-label': title } }),
      el('h3', { role: 'heading', text: title }),
      el('span', { text: { kind: 'price', len: 6, sample: '$12.99' }, style: { fontWeight: 700 } }),
      el('button', {
        role: 'button',
        text: 'Add to cart',
        classes: ['btn', 'btn-primary'],
        style: { backgroundColor: 'rgb(0, 0, 0)' },
      }),
    ),
  );

const page = buildSnapshot(
  el(
    'body',
    { rect: [0, 0, 1440, 2000] },
    el(
      'header',
      { role: 'banner' },
      el(
        'nav',
        { role: 'navigation' },
        el(
          'ul',
          { role: 'list' },
          ...times(
            5,
            // The link fills its item: one box, so the item stays the component (tightest-box.ts).
            el(
              'li',
              { role: 'listitem', rect: [0, 0, 120, 40] },
              el('a', { role: 'link', text: 'Shop', rect: [0, 0, 120, 40], style: { display: 'block' } }),
            ),
          ),
        ),
      ),
    ),
    el(
      'main',
      { role: 'main' },
      el(
        'ul',
        { role: 'list', style: { display: 'grid' } },
        card('Blue shirt'),
        card('Red dress'),
        card('Green hat'),
      ),
    ),
  ),
);

describe('analyzeSnapshot', () => {
  const analysis = analyzeSnapshot(page);

  const byDescriptor = (descriptor: string) =>
    analysis.components.find((component) => component.descriptor === descriptor);

  it('finds the repeated product card, its button and the nav items', () => {
    const descriptors = analysis.components.map((c) => `${c.instanceCount} ${c.descriptor}`);
    expect(descriptors).toContain('3 article(img, h3, span[price], button)');
    expect(descriptors).toContain('3 button');
    expect(descriptors).toContain('5 li(a)');
  });

  it('folds the link filling each nav item into the item as a part', () => {
    const navItem = byDescriptor('li(a)');
    expect(navItem?.parts.map((part) => [part.descriptor, part.instanceCount, part.coverage])).toEqual([
      ['a', 5, 1],
    ]);
    expect(analysis.components.some((component) => component.descriptor === 'a')).toBe(false);
  });

  it('keeps landmarks that occur once, with a landmark inside another as its part', () => {
    const landmarks = analysis.components.filter((c) => c.landmark);
    expect(landmarks.map((c) => c.role)).toEqual(['banner']);
    expect(landmarks[0]?.parts.map((part) => part.role)).toEqual(['navigation']);
  });

  it('never lists the main content area: it holds the components rather than being one', () => {
    expect(analysis.components.some((c) => c.role === 'main')).toBe(false);
  });

  it('reports the class tokens every instance shares, without utilities or per-instance names', () => {
    expect(byDescriptor('article(img, h3, span[price], button)')?.classTokens).toEqual(['product-tile']);
  });

  it('lists every member atom, each pointing at its top-level component', () => {
    const ids = new Set(analysis.components.map((component) => component.id));
    expect(analysis.atoms.every((atom) => ids.has(atom.component))).toBe(true);
    const listed = analysis.components.flatMap((c) => [...c.atoms, ...c.parts.flatMap((p) => p.atoms)]);
    expect(analysis.atoms.map((atom) => atom.id).sort()).toEqual([...listed].sort());
  });

  it('scores every component with a confidence band', () => {
    for (const { confidence } of analysis.components) {
      expect(confidence.score).toBeGreaterThanOrEqual(0);
      expect(confidence.score).toBeLessThanOrEqual(1);
    }
    expect(byDescriptor('article(img, h3, span[price], button)')?.confidence.band).toBe('high');
  });

  it('produces a result that matches the published schema', () => {
    expect(() => pageAnalysisSchema.parse(analysis)).not.toThrow();
  });

  it('is deterministic apart from timings', () => {
    const clock = () => 0;
    expect(analyzeSnapshot(page, { now: clock })).toEqual(analyzeSnapshot(page, { now: clock }));
  });

  it('times each phase with the injected clock', () => {
    let tick = 0;
    const { timings } = analyzeSnapshot(page, { now: () => (tick += 2) });
    expect(timings).toEqual({
      tree: 2,
      candidates: 2,
      fingerprints: 2,
      atoms: 2,
      clustering: 2,
      refine: 2,
      total: 12,
    });
  });

  it('applies settings overrides', () => {
    const strict = analyzeSnapshot(page, { settings: { minComponentInstances: 4 } });
    expect(strict.components.every((c) => c.instanceCount >= 4 || c.landmark)).toBe(true);
    expect(strict.components.map((c) => c.descriptor)).toContain('li(a)');
  });

  it('leaves out components below minConfidence, with their atoms, and keeps the others’ names', () => {
    const cut = Math.min(...analysis.components.map((c) => c.confidence.score)) + 1e-9;
    const confident = analyzeSnapshot(page, { settings: { minConfidence: cut } });
    const kept = analysis.components.filter((c) => c.confidence.score >= cut);
    expect(kept.length).toBeLessThan(analysis.components.length);
    expect(confident.components.map((c) => [c.id, c.name])).toEqual(kept.map((c) => [c.id, c.name]));
    const listed = confident.components.flatMap((c) => [...c.atoms, ...c.parts.flatMap((p) => p.atoms)]);
    expect(confident.atoms.map((atom) => atom.id).sort()).toEqual([...listed].sort());
  });

  it('rejects out-of-range settings with a typed error', () => {
    expect(() => analyzeSnapshot(page, { settings: { minConfidence: 1.1 } })).toThrow(EngineError);
    expect(() => analyzeSnapshot(page, { settings: { minCandidateArea: -1 } })).toThrow(EngineError);
    expect(() => analyzeSnapshot(page, { settings: { mergeThreshold: 1.5 } })).toThrow(EngineError);
    expect(() => analyzeSnapshot(page, { settings: { styleWeight: Number.NaN } })).toThrow(EngineError);
    expect(() => analyzeSnapshot(page, { settings: { structureWeight: 0, styleWeight: 0 } })).toThrow(
      'cannot both be 0',
    );
  });
});
