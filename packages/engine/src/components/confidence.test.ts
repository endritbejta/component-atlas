import { describe, expect, it } from 'vitest';
import { CONFIDENCE_MEDIUM, DEFAULT_SETTINGS } from '../config';
import { confidence, confidenceBand, consistency, highShortfall, semanticScore, support } from './confidence';

describe('confidence', () => {
  it('weights the inputs as CONFIDENCE_WEIGHTS says', () => {
    const inputs = { cohesion: 1, support: 1, separation: 0.5, semantic: 0.5, consistency: 0, standalone: 1 };
    // 0.10 + 0.20 + 0.20 · 0.5 + 0.15 · 0.5 + 0 + 0.25
    expect(confidence(inputs).score).toBeCloseTo(0.725);
    expect(confidence(inputs).inputs).toEqual(inputs);
  });

  it('is 1 when every input is', () => {
    const inputs = { cohesion: 1, support: 1, separation: 1, semantic: 1, consistency: 1, standalone: 1 };
    expect(confidence(inputs)).toMatchObject({ score: 1, band: 'high' });
  });

  it('takes a lone piece of other components out of the High band, however cohesive it is', () => {
    const piece = { cohesion: 1, support: 1, separation: 1, semantic: 1, consistency: 1, standalone: 0 };
    expect(confidence(piece).band).toBe('medium');
  });

  it('scores a strong naming rule 1, a weak one 0.5 and the structural fallback 0', () => {
    expect([semanticScore('strong'), semanticScore('weak'), semanticScore('fallback')]).toEqual([1, 0.5, 0]);
  });

  it('halves a name another component also earned, and gives none for one told apart only by a number', () => {
    expect(semanticScore('strong', 'sole')).toBe(1);
    expect(semanticScore('strong', 'qualified')).toBe(0.5);
    expect(semanticScore('weak', 'qualified')).toBe(0.25);
    expect(semanticScore('strong', 'ordinal')).toBe(0);
  });

  it.each([
    [0.8, 'high'],
    [0.79, 'medium'],
    [0.6, 'medium'],
    [0.59, 'low'],
  ] as const)('bands %d as %s', (score, band) => {
    expect(confidenceBand(score, 1)).toBe(band);
  });

  it('keeps a High score out of the High band when its name is a guess, the tag or not its own', () => {
    for (const semantic of [
      semanticScore('weak'),
      semanticScore('fallback'),
      semanticScore('strong', 'qualified'),
    ])
      expect(confidenceBand(0.95, semantic)).toBe('medium');
    expect(confidenceBand(0.95, semanticScore('strong'))).toBe('high');
  });

  it('says what keeps a Medium component out of High, by the rule that banded it', () => {
    const weak = semanticScore('weak');
    const shortfall = (score: number, semantic: number) =>
      highShortfall(score, semantic, confidenceBand(score, semantic));
    expect(shortfall(0.91, weak)).toEqual({ scoreUnder: null, name: true });
    expect(shortfall(0.7, 1)).toEqual({ scoreUnder: 0.8, name: false });
    expect(shortfall(0.7, weak)).toEqual({ scoreUnder: 0.8, name: true });
    expect(shortfall(0.9, 1)).toBeNull(); // High
    expect(shortfall(0.5, 1)).toBeNull(); // Low
  });

  it('finds nothing short in a Medium band an older engine set by another rule', () => {
    expect(highShortfall(0.85, 1, 'medium')).toBeNull();
  });

  it('never cuts a component for its name: the gate moves High to Medium, not Medium to Low', () => {
    expect(confidenceBand(0.7, 0)).toBe('medium');
    expect(confidenceBand(0.59, 1)).toBe('low');
  });

  it('leaves the Low band out of the inventory by default', () => {
    expect(DEFAULT_SETTINGS.minConfidence).toBe(CONFIDENCE_MEDIUM);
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
