import { describe, expect, it } from 'vitest';
import { SaveTracker } from './save-tracker';

describe('SaveTracker', () => {
  it('hands out one promise per scan, before or after the save settles', async () => {
    const tracker = new SaveTracker();
    const early = tracker.whenSaved('a');
    expect(tracker.whenSaved('a')).toBe(early);
    tracker.settle('a', true);
    tracker.settle('b', false);
    expect(await early).toBe(true);
    expect(await tracker.whenSaved('b')).toBe(false);
  });
});
