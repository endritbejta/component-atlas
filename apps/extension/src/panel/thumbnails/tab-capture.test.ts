import { describe, expect, it } from 'vitest';
import { classifyCaptureFailure } from './tab-capture';

describe('classifyCaptureFailure', () => {
  it.each([
    ["Either the '<all_urls>' or 'activeTab' permission is required.", 'no_access'],
    [
      'Cannot access contents of url "chrome://version/". Extension manifest must request permission.',
      'no_access',
    ],
    ['The extensions gallery cannot be scripted.', 'no_access'],
    ['This request exceeds the MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND quota.', 'rate_limited'],
    ['No tab with id: 12.', 'page_gone'],
    ['No window with id: 3.', 'page_gone'],
    ['Failed to capture tab: unknown error', 'image_failed'],
  ] as const)('%s → %s', (message, code) => {
    expect(classifyCaptureFailure(message)).toBe(code);
  });
});
