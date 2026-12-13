import type { Confidence } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { describeHighShortfall } from './confidence-copy';

const confidence = (score: number, band: Confidence['band'], semantic: number): Confidence => ({
  score,
  band,
  inputs: { cohesion: 1, support: 1, separation: 1, semantic, consistency: 1, standalone: 1 },
});

describe('describeHighShortfall', () => {
  it('explains a Medium component that scores above some High ones: its name is short', () => {
    expect(describeHighShortfall(confidence(0.91, 'medium', 0.5))).toBe(
      'Not High: its name is a guess or not its own.',
    );
  });

  it('names the score, or both, when that is what is short', () => {
    expect(describeHighShortfall(confidence(0.7, 'medium', 1))).toBe('Not High: its score is under 0.80.');
    expect(describeHighShortfall(confidence(0.7, 'medium', 0))).toBe(
      'Not High: its score is under 0.80, and its name is a guess or not its own.',
    );
  });

  it('says nothing for High, or for a Medium band an older engine set by its own rule', () => {
    expect(describeHighShortfall(confidence(0.9, 'high', 1))).toBeNull();
    expect(describeHighShortfall(confidence(0.85, 'medium', 1))).toBeNull();
  });
});
