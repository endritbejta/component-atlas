import { describe, expect, it } from 'vitest';
import { pageIdentity } from './page-identity';

describe('pageIdentity', () => {
  it.each([
    ['https://Shop.Example.com/category/shoes?sort=price#top', 'https://shop.example.com/category/shoes'],
    ['https://shop.example.com/category/shoes/', 'https://shop.example.com/category/shoes'],
    ['https://shop.example.com', 'https://shop.example.com/'],
    ['http://127.0.0.1:5173/page.html', 'http://127.0.0.1:5173/page.html'],
  ])('%s → %s', (url, key) => {
    expect(pageIdentity(url)?.key).toBe(key);
  });

  it('gives the site as the origin, and local files one site of their own', () => {
    expect(pageIdentity('https://shop.example.com/a')?.origin).toBe('https://shop.example.com');
    expect(pageIdentity('file:///Users/me/page.html')).toEqual({
      key: 'file:///Users/me/page.html',
      origin: 'file://',
    });
  });

  it.each(['about:blank', 'chrome://extensions/', 'not a url'])('has no identity for %s', (url) => {
    expect(pageIdentity(url)).toBeNull();
  });
});
