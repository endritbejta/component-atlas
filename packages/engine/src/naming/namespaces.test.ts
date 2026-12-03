import { describe, expect, it } from 'vitest';
import { namespacePrefixes, stripNamespace } from './namespaces';

const library = [
  'va-card',
  'va-button',
  'va-timeline-item',
  'va-data-table',
  'va-sidebar',
  'va-chip',
  'va-icon',
  'va-badge',
];

describe('namespacePrefixes', () => {
  it('finds a short prefix on many tokens', () => {
    expect([...namespacePrefixes(library)]).toEqual(['va']);
  });

  it('needs NAMESPACE_MIN_TOKENS distinct tokens', () => {
    expect(namespacePrefixes(library.slice(0, 7)).size).toBe(0);
  });

  it('skips long section words, words used elsewhere, and component words', () => {
    const section = library.map((token) => token.replace(/^va/, 'testimonial'));
    expect(namespacePrefixes(section).size).toBe(0);
    expect(namespacePrefixes([...library, 'card-va']).size).toBe(0);
    expect(namespacePrefixes([...library, 'va']).size).toBe(0);
    expect(namespacePrefixes(library.map((token) => token.replace(/^va/, 'nav'))).size).toBe(0);
  });
});

describe('stripNamespace', () => {
  const namespaces = new Set(['va']);

  it('drops the prefix and its separator', () => {
    expect(stripNamespace('va-timeline-item', namespaces)).toBe('timeline-item');
    expect(stripNamespace('va_card', namespaces)).toBe('card');
  });

  it('leaves other tokens alone', () => {
    expect(stripNamespace('vacation-card', namespaces)).toBe('vacation-card');
    expect(stripNamespace('card', namespaces)).toBe('card');
  });
});
