import type { ReviewItem } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { readReviewItems } from './review-files';
import {
  GENERATED_END,
  GENERATED_START,
  checkReviewItems,
  renderReviewItems,
  runReviewItems,
  withGeneratedSection,
} from './review-items';

const item = (overrides: Partial<ReviewItem> = {}): ReviewItem => ({
  id: 'news-hn-x',
  page: 'news-hn',
  kind: 'scope',
  source: 'task 12',
  components: [],
  question: 'Q?',
  why: 'Why.',
  ...overrides,
});

describe('the committed review items', () => {
  it('name pages, components and selectors that exist', async () => {
    expect(await checkReviewItems(await readReviewItems())).toEqual([]);
  });

  it('are what the review guide lists', async () => {
    expect((await runReviewItems()).guide).toBe('up_to_date');
  });
});

describe('checkReviewItems', () => {
  it('flags unknown pages, components and empty selectors', async () => {
    const problems = await checkReviewItems([
      item({ page: 'no-such-page', id: 'a' }),
      item({ id: 'b', components: ['no-such-component'] }),
      item({ id: 'c', selector: 'marquee.nothing' }),
    ]);
    expect(problems).toEqual([
      { item: 'a', problem: 'no-such-page has no labels' },
      { item: 'b', problem: 'news-hn has no component no-such-component' },
      { item: 'c', problem: 'selector marquee.nothing matches nothing on news-hn' },
    ]);
  });
});

describe('the guide section', () => {
  it('renders items by page and replaces only the text between the markers', () => {
    const rendered = renderReviewItems([item({ impact: 0.25, components: ['row'], selector: 'tr' })]);
    expect(rendered).toContain('### news-hn');
    expect(rendered).toContain('- **Q?** (scope, task 12, impact 0.25)');
    expect(rendered).toContain('About: `row`, selector `tr`.');
    const guide = `intro\n${GENERATED_START}\nold\n${GENERATED_END}\nafter\n`;
    expect(withGeneratedSection(guide, 'new\n')).toBe(
      `intro\n${GENERATED_START}\n<!-- prettier-ignore-start -->\n\nnew\n<!-- prettier-ignore-end -->\n${GENERATED_END}\nafter\n`,
    );
    expect(() => withGeneratedSection('no markers', 'x')).toThrow(/markers/);
  });
});
