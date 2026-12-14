import { describe, expect, it } from 'vitest';
import { normaliseClasses } from '../normalise/classes/normalise-classes';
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

describe('a prefix glued to the name in PascalCase', () => {
  it('is found once normalisation keeps the word breaks: MuiListItem-root reads as mui-list-item-root', () => {
    const classes = ['Button', 'Chip', 'ListItem', 'Select', 'Card', 'Stack', 'Avatar', 'Badge'].map(
      (name) => `Mui${name}-root`,
    );
    const { tokens } = normaliseClasses(classes);
    const namespaces = namespacePrefixes(tokens);
    expect([...namespaces]).toEqual(['mui']);
    expect(stripNamespace('mui-list-item-root', namespaces)).toBe('list-item-root');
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
