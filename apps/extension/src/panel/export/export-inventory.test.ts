import { describe, expect, it } from 'vitest';
import { exportFilename } from './export-inventory';

const scan = (pageKey: string) => ({
  id: 's',
  pageKey,
  origin: new URL(pageKey).origin,
  scannedAt: Date.UTC(2026, 10, 29, 10, 15, 0, 123),
  engineVersion: '0.3.0',
  extractorVersion: '0.2.0',
  settingsHash: '0000000000000000',
  stats: { elements: 1, truncated: false, viewport: { width: 1, height: 1 } },
});

describe('exportFilename', () => {
  it('names the page and the scan’s time, so the same scan always gets the same name', () => {
    expect(exportFilename(scan('https://shop.example.com/category/shoes'), 'json')).toBe(
      'component-atlas-shop.example.com-category-shoes-20261129T101500Z.json',
    );
    expect(exportFilename(scan('http://127.0.0.1:5173/'), 'markdown')).toBe(
      'component-atlas-127.0.0.1-5173-20261129T101500Z.md',
    );
  });
});
