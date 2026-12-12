import { describe, expect, it } from 'vitest';
import { duration } from './Overview';

describe('duration', () => {
  it('reads as minutes under an hour and as hours and minutes above', () => {
    expect(duration(13.2)).toBe('13 min');
    expect(duration(90)).toBe('1 h 30 min');
    expect(duration(320.4)).toBe('5 h 20 min');
    expect(duration(61)).toBe('1 h 01 min');
  });
});
