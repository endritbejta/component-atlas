import type { Component } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { analyzeSnapshot } from '../analyze';
import { buildSnapshot, el, times, type ElementSpec } from '../testing/snapshot-builder';

/** Padded, so the cell is a candidate of its own and no transparent wrapper. */
const cell = (props: Partial<ElementSpec>, child: ElementSpec) =>
  el('li', { role: 'listitem', style: { padding: [8, 8, 8, 8] }, ...props }, child);

const article = el(
  'article',
  { role: 'article' },
  el('img', { role: 'img', rect: [0, 0, 200, 200] }),
  el('h3', { role: 'heading', text: 'Title' }),
  el('p', { text: 'Blurb' }),
);
const boxedLink = el('a', {
  role: 'link',
  text: 'Home',
  style: { backgroundColor: 'rgb(0, 0, 0)', borderRadius: '1-4' },
});
const button = el('button', { role: 'button', text: 'Buy', style: { backgroundColor: 'rgb(0, 0, 0)' } });

const tags = (components: readonly Component[]) => components.map((c) => c.tag).sort();
const analyse = (...children: ElementSpec[]) => analyzeSnapshot(buildSnapshot(el('body', {}, ...children)));

describe('frames', () => {
  it('drops the unstyled grid cell around every article: the article is the component', () => {
    const analysis = analyse(el('ul', { role: 'list' }, ...times(3, cell({}, article))));
    expect(tags(analysis.components)).toContain('article');
    expect(tags(analysis.components)).not.toContain('li');
    expect(analysis.counts.frames).toBe(1);
  });

  it('drops an unnamed form around a lone button: the button is the component', () => {
    const form = el('form', { role: 'form', style: { padding: [4, 4, 4, 4] } }, button);
    const analysis = analyse(...times(3, el('div', {}, form, el('p', { text: 'x' }))));
    expect(tags(analysis.components)).toContain('button');
    expect(tags(analysis.components)).not.toContain('form');
  });

  it('never sees a padded list item around a painted link: candidate selection already took the link', () => {
    const analysis = analyse(el('ul', { role: 'list' }, ...times(3, cell({}, boxedLink))));
    expect(tags(analysis.components)).toEqual(['a']);
    expect(analysis.counts.frames).toBe(0);
  });

  it('keeps an interactive host: the link around a story card is what the user clicks', () => {
    const story = el(
      'div',
      { style: { boxShadow: true } },
      el('h2', { role: 'heading', text: 'T' }),
      el('p', { text: 'b' }),
    );
    const analysis = analyse(...times(3, el('a', { role: 'link', style: { display: 'block' } }, story)));
    expect(tags(analysis.components)).toContain('a');
  });
});
