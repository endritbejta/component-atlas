import { describe, expect, it } from 'vitest';
import { classifyInjectionFailure, isRestrictedUrl } from './restricted-pages';

describe('isRestrictedUrl', () => {
  it.each([
    'chrome://extensions/',
    'chrome-extension://abcdefghijklmnop/page.html',
    'about:blank',
    'https://chromewebstore.google.com/detail/some-extension/id',
    'https://chrome.google.com/webstore/category/extensions',
  ])('treats %s as restricted', (url) => {
    expect(isRestrictedUrl(url)).toBe(true);
  });

  it.each([
    'https://example.com/',
    'https://chrome.google.com/intl/en/chrome/',
    'file:///tmp/a.html',
    'not a url',
  ])('lets %s through to the injection attempt', (url) => {
    expect(isRestrictedUrl(url)).toBe(false);
  });
});

describe('classifyInjectionFailure', () => {
  it.each([
    ['Cannot access a chrome:// URL', 'restricted_page'],
    ['Cannot access a chrome-extension:// URL of different extension', 'restricted_page'],
    ['The extensions gallery cannot be scripted.', 'restricted_page'],
    [
      'Cannot access contents of the page. Extension manifest must request permission to access the respective host.',
      'no_access',
    ],
    ['No tab with id: 12.', 'internal'],
  ] as const)('maps "%s" to %s', (message, code) => {
    expect(classifyInjectionFailure(message)).toBe(code);
  });
});
