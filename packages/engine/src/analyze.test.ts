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
            el(
              'li',
              { role: 'listitem' },
              el('a', { role: 'link', text: 'Shop', style: { display: 'block' } }),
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

  it('finds the repeated product card, its button and the nav items', () => {
    const descriptors = analysis.atoms.map((atom) => `${atom.instanceCount} ${atom.descriptor}`);
    expect(descriptors).toContain('3 article(img, h3, span[price], button)');
    expect(descriptors).toContain('3 button');
    expect(descriptors).toContain('5 li(a)');
  });

  it('keeps landmarks that occur once', () => {
    const landmarks = analysis.atoms.filter((atom) => atom.landmark).map((atom) => atom.role);
    expect(landmarks.sort()).toEqual(['banner', 'main', 'navigation']);
  });

  it('reports the class tokens every instance shares, without utilities or per-instance names', () => {
    const article = analysis.atoms.find((atom) => atom.tag === 'article');
    expect(article?.classTokens).toEqual(['product-tile']);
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
    expect(timings).toEqual({ tree: 2, candidates: 2, fingerprints: 2, atoms: 2, total: 8 });
  });

  it('applies settings overrides', () => {
    const strict = analyzeSnapshot(page, { settings: { minAtomInstances: 4 } });
    expect(strict.atoms.every((atom) => atom.instanceCount >= 4 || atom.landmark)).toBe(true);
  });

  it('rejects out-of-range settings with a typed error', () => {
    expect(() => analyzeSnapshot(page, { settings: { minCandidateArea: -1 } })).toThrow(EngineError);
  });
});
