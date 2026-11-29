import { describe, expect, it } from 'vitest';
import { confidence, confidenceBand, consistency, semanticScore, support } from './confidence';

describe('confidence', () => {
  it('weights the inputs as the plan does', () => {
    const inputs = { cohesion: 1, support: 1, separation: 0.5, semantic: 0.5, consistency: 0 };
    // 0.35 + 0.20 + 0.20 · 0.5 + 0.15 · 0.5 + 0
    expect(confidence(inputs).score).toBeCloseTo(0.725);
    expect(confidence(inputs).inputs).toEqual(inputs);
  });

  it('is 1 when every input is', () => {
    expect(confidence({ cohesion: 1, support: 1, separation: 1, semantic: 1, consistency: 1 })).toMatchObject(
      {
        score: 1,
        band: 'high',
      },
    );
  });

  it('scores a strong naming rule 1, a weak one 0.5 and the structural fallback 0', () => {
    expect([semanticScore('strong'), semanticScore('weak'), semanticScore('fallback')]).toEqual([1, 0.5, 0]);
  });

  it.each([
    [0.8, 'high'],
    [0.79, 'medium'],
    [0.6, 'medium'],
    [0.59, 'low'],
  ] as const)('bands %d as %s', (score, band) => {
    expect(confidenceBand(score)).toBe(band);
  });

  it('gives full support from 7 instances', () => {
    expect(support(1)).toBeCloseTo(1 / 3);
    expect(support(3)).toBeCloseTo(2 / 3);
    expect(support(7)).toBe(1);
    expect(support(500)).toBe(1);
  });

  it('measures consistency as the larger share of a common parent or a common style scope', () => {
    expect(consistency([])).toBe(0);
    expect(
      consistency([
        { context: 'ul', scopes: [] },
        { context: 'ul', scopes: [] },
        { context: 'div', scopes: [] },
        { context: 'section', scopes: [] },
      ]),
    ).toBe(0.5);
    expect(
      consistency([
        { context: 'ul', scopes: ['data-v-1'] },
        { context: 'div', scopes: ['data-v-1'] },
        { context: 'p', scopes: ['data-v-1'] },
      ]),
    ).toBe(1);
  });
});
