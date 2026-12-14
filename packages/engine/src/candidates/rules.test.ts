import type { RejectionReason, StyleVector } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../config';
import { buildNodes, el, times, type ElementSpec } from '../testing/snapshot-builder';
import { buildLogicalTree } from '../tree/logical-tree';
import { buildSnapshotTree } from '../tree/snapshot-tree';
import { isLandmark, rejectionReason } from './rules';
import { nodeFacts } from './select';

/** The verdict on the root of `spec`. */
function judge(spec: ElementSpec): RejectionReason | null {
  const logical = buildLogicalTree(
    buildSnapshotTree(buildNodes(spec)),
    DEFAULT_SETTINGS.wrapperRectTolerancePx,
  );
  return rejectionReason(nodeFacts(logical, 0), DEFAULT_SETTINGS);
}

const big = [0, 0, 200, 50] as const;
const box: Partial<StyleVector> = { padding: [8, 8, 8, 8] };
const span = (text = 'x') => el('span', { text });

describe('isLandmark', () => {
  it('counts a form or region only with an accessible name, as ARIA does', () => {
    const [form, named, nav] = buildNodes(
      el(
        'div',
        {},
        el('form', { role: 'form' }),
        el('form', { role: 'form', attrs: { 'aria-label': 'Search' } }),
        el('nav', { role: 'navigation' }),
      ),
    ).slice(1);
    expect([form, named, nav].map((node) => node !== undefined && isLandmark(node))).toEqual([
      false,
      true,
      true,
    ]);
  });
});

describe('computer text (code, kbd)', () => {
  it('keeps a code block whose unpainted pre collapses onto the code: the box is laid out as a block', () => {
    const logical = buildLogicalTree(
      buildSnapshotTree(
        buildNodes(
          el(
            'pre',
            { rect: [...big], style: { display: 'block' } },
            el('code', {
              rect: [...big],
              text: 'x = 1',
              style: { ...box, display: 'inline', backgroundColor: 'rgb(30, 30, 30)' },
            }),
          ),
        ),
      ),
      DEFAULT_SETTINGS.wrapperRectTolerancePx,
    );
    const [code] = logical.nodes;
    expect(code).toBe(1);
    expect(rejectionReason(nodeFacts(logical, code ?? -1), DEFAULT_SETTINGS)).toBeNull();
  });
});

describe('candidate rules (plan §6.4)', () => {
  it.each<readonly [string, ElementSpec, RejectionReason | null]>([
    // Size and visibility.
    ['a closed dialog', el('div', { role: 'dialog', hidden: 'dialog', style: box }), 'hidden'],
    ['a 7 × 9 dot (63 px²)', el('span', { rect: [0, 0, 7, 9], style: box }), 'too_small'],
    ['an 8 × 8 count badge (64 px²)', el('span', { rect: [0, 0, 8, 8], style: box, text: '3' }), null],
    ['a 401-element section', el('section', {}, ...times(400, span())), 'too_large'],
    ['a 400-element section', el('section', {}, ...times(399, span())), null],
    ['a 401-element landmark', el('nav', { role: 'navigation' }, ...times(400, span())), null],
    ['a 401-element main content area', el('main', { role: 'main' }, ...times(400, span())), 'too_large'],
    // Plain text.
    ['an unstyled text span', el('span', { text: 'Hello', rect: [...big] }), 'plain_text'],
    ['an unstyled heading', el('h3', { role: 'heading', text: 'Title' }), 'plain_text'],
    ['a padded text badge', el('span', { text: 'New', style: box }), null],
    ['a text button', el('button', { role: 'button', text: 'Buy' }), null],
    // Units the author names: a category tag drawn as plain text has no box or role to show it.
    ['a plain-text tag its class names', el('span', { text: 'World', classes: ['meta-data-tag'] }), null],
    [
      'a plain-text tag its test id names',
      el('span', { text: 'Asia', attrs: { 'data-testid': 'card-metadata-tag' } }),
      null,
    ],
    [
      'a plain-text span named as a list of tags',
      el('span', { text: 'World', classes: ['tags'] }),
      'plain_text',
    ],
    [
      'an inline text link in prose',
      el('a', { role: 'link', text: 'docs', style: { display: 'inline' } }),
      'plain_text',
    ],
    [
      'a block text link (nav item)',
      el('a', { role: 'link', text: 'Home', style: { display: 'block' } }),
      null,
    ],
    // Computer text in a line is typography, painted or not, in a sentence or not.
    [
      'a painted inline code literal',
      el('code', {
        text: 'str.join',
        style: { ...box, display: 'inline', backgroundColor: 'rgb(214, 214, 214)' },
      }),
      'plain_text',
    ],
    [
      'a boxed key hint set inline-block',
      el('kbd', { text: 'K', style: { ...box, display: 'inline-block', borderStyle: 'solid' } }),
      'plain_text',
    ],
    [
      'a code element laid out as a block (a code panel)',
      el('code', { text: 'npm install', style: { ...box, display: 'block' } }),
      null,
    ],
    [
      'a clickable inline code chip',
      el('code', { role: 'button', text: 'copy', style: { ...box, display: 'inline-block' } }),
      null,
    ],
    // A block of type: headings, paragraphs and phrasing, unpainted.
    [
      'a padded title row holding a heading',
      el('div', { style: box }, el('h3', { role: 'heading', text: 'Revenue' })),
      'plain_text',
    ],
    [
      'a heading and its lede',
      el(
        'div',
        {},
        el('h2', { role: 'heading', text: 'Built for scale' }),
        el('p', { text: 'Ship faster.' }),
      ),
      'plain_text',
    ],
    [
      'a painted box holding a heading and text (a card)',
      el(
        'div',
        { style: { ...box, backgroundColor: 'rgb(255, 255, 255)', boxShadow: true } },
        el('h3', { role: 'heading', text: 'Plan' }),
        el('p', { text: 'For teams' }),
      ),
      null,
    ],
    [
      'a heading beside an icon',
      el(
        'div',
        {},
        el('svg', { leaf: 'svg', rect: [0, 0, 24, 24] }),
        el('h3', { role: 'heading', text: 'Fast' }),
      ),
      null,
    ],
    [
      'a heading over a painted count',
      el(
        'div',
        {},
        el('h3', { role: 'heading', text: 'Inbox' }),
        el('span', { text: '3', style: { ...box, backgroundColor: 'rgb(255, 0, 0)' } }),
      ),
      null,
    ],
    [
      'a list item of words (a semantic unit)',
      el('li', { role: 'listitem' }, span('Fast'), span('builds')),
      null,
    ],
    // Meaningful.
    ['a bare single-child div', el('div', {}, span()), 'not_meaningful'],
    [
      'a wrapper its class names around a button',
      el('div', { classes: ['button-wrapper'] }, span()),
      'not_meaningful',
    ],
    ['a div with two children', el('div', {}, span(), span()), null],
    ['a div with a background', el('div', { style: { backgroundColor: 'rgb(0, 0, 0)' } }, span()), null],
    ['a div with a shadow', el('div', { style: { boxShadow: true } }, span()), null],
    [
      'a div with a border',
      el('div', { style: { borderWidth: [1, 1, 1, 1], borderStyle: 'solid' } }, span()),
      null,
    ],
    [
      'a link wrapping an image',
      el('a', { role: 'link', style: { display: 'inline' } }, el('img', { role: 'img' })),
      null,
    ],
    ['an input', el('input', { role: 'textbox', leaf: 'input' }), null],
    ['a tab', el('div', { role: 'tab' }, span()), null],
    ['an article', el('article', { role: 'article' }, span()), null],
    ['a list item around a link', el('li', { role: 'listitem' }, el('a', { role: 'link', text: 'x' })), null],
    ['a custom element', el('product-card', {}, span()), null],
    ['a single-child landmark', el('nav', { role: 'navigation' }, span()), null],
  ])('%s → %s', (_, spec, verdict) => {
    expect(judge(spec)).toBe(verdict);
  });
});

/** The verdict on node `id` (pre-order, the root is 0) of `spec`. */
function judgeAt(spec: ElementSpec, id: number): RejectionReason | null {
  const logical = buildLogicalTree(
    buildSnapshotTree(buildNodes(spec)),
    DEFAULT_SETTINGS.wrapperRectTolerancePx,
  );
  return rejectionReason(nodeFacts(logical, id), DEFAULT_SETTINGS);
}

const inline = (tag: string, text: string, style: Partial<StyleVector> = {}) =>
  el(tag, { text, style: { display: 'inline', ...style } });
/** An unpainted link laid out inline: a word of its line unless the line is a run of links. */
const textLink = (text: string) =>
  el('a', { role: 'link', text, rect: [0, 0, 40, 16], style: { display: 'inline' } });
const paint: Partial<StyleVector> = { backgroundColor: 'rgb(240, 240, 240)', padding: [2, 4, 2, 4] };
const sentence = 'The function returns a new list of the items.';
const square: [number, number, number, number] = [0, 0, 40, 40];
const dot: Partial<StyleVector> = { backgroundColor: 'rgb(47, 179, 68)', borderRadius: 'pill' };
/** A heading's anchor link laid out inline-block, as docs themes draw it, holding the heading's words. */
const permalink = (href: string) =>
  el('a', { role: 'link', text: 'Usage', attrs: { href }, style: { display: 'inline-block' } });
/** One line of code: token spans, painted when it is the active line. */
const codeLine = (style: Partial<StyleVector> = {}) =>
  el('div', { style }, inline('span', 'const'), inline('span', ' x = 1;'));

describe('candidate rules in their surroundings', () => {
  it.each<readonly [string, ElementSpec, number, RejectionReason | null]>([
    // Text flow: a word of a sentence is typography, however it is painted.
    [
      'painted inline code in a sentence',
      el('p', { text: sentence }, inline('code', 'len', paint)),
      1,
      'plain_text',
    ],
    [
      'a painted count beside a short label',
      el('li', { text: 'Inbox' }, inline('span', '3', paint)),
      1,
      null,
    ],
    [
      'an unpainted padded word beside a label',
      el('li', { text: 'Inbox' }, inline('em', 'new', box)),
      1,
      'plain_text',
    ],
    ['a paragraph of phrasing', el('p', {}, inline('span', sentence), inline('a', 'more')), 0, 'plain_text'],
    // A line of links and separators is a navigation set as text; a word between links makes a sentence.
    [
      'a link in a run of links',
      el('div', { text: ' |  | ' }, textLink('new'), textLink('past'), textLink('ask')),
      1,
      null,
    ],
    [
      'a link among words',
      el('div', { text: ' and  or ' }, textLink('Terms'), textLink('Privacy'), textLink('Cookies')),
      1,
      'plain_text',
    ],
    [
      'a painted paragraph (a callout)',
      el('p', { style: paint }, inline('span', sentence), inline('a', 'more')),
      0,
      null,
    ],
    ['a definition term', el('dt', {}, inline('code', 'len'), inline('span', '(s)')), 0, 'plain_text'],
    // A group of parts, not of words: two words of a phrase are one line of text.
    [
      'a span of two words',
      el('div', {}, el('span', {}, inline('em', 'new'), inline('code', 'len'))),
      1,
      'plain_text',
    ],
    [
      'a span of two blocks',
      el('div', {}, el('span', {}, el('span', { text: 'new' }), el('span', { text: 'len' }))),
      1,
      null,
    ],
    [
      'a paragraph of icon glyphs (a rating), whose glyphs are parts',
      el('div', {}, el('p', {}, inline('i', ''), inline('i', ''), inline('i', ''))),
      1,
      null,
    ],
    // A docs section's title: the heading's words sit in its link to itself, laid out as a block.
    [
      'a title row whose heading holds its permalink',
      el('div', { style: box }, el('h2', { role: 'heading' }, permalink('#usage'))),
      0,
      'plain_text',
    ],
    [
      'a title row whose heading ends in a permalink glyph',
      el(
        'div',
        { style: box },
        el(
          'h2',
          { role: 'heading', text: 'Usage' },
          el('a', { role: 'link', text: '¶', attrs: { href: '#usage' }, style: { display: 'inline' } }),
        ),
      ),
      0,
      'plain_text',
    ],
    [
      'a title row whose heading links to another page',
      el('div', { style: box }, el('h2', { role: 'heading' }, permalink('/usage'))),
      0,
      null,
    ],
    [
      'a painted permalink: a button-like anchor, not the heading’s type',
      el(
        'div',
        { style: box },
        el(
          'h2',
          { role: 'heading' },
          el('a', {
            role: 'link',
            text: 'Usage',
            attrs: { href: '#usage' },
            style: { ...paint, display: 'inline-block' },
          }),
        ),
      ),
      0,
      null,
    ],
    // What is typed in an editable text box (a code editor's surface) is text, line by line.
    [
      'a highlighted line of a code editor',
      el('div', { role: 'textbox' }, codeLine(paint), codeLine()),
      1,
      'plain_text',
    ],
    ['the same highlighted line outside a text box', el('div', {}, codeLine(paint), codeLine()), 1, null],
    // Slots and faces of something else.
    ['a table cell', el('td', { role: 'cell' }, span(), span()), 0, 'not_meaningful'],
    [
      'a clickable table cell (a calendar day)',
      el('td', { role: 'cell', style: { cursor: 'pointer' } }, span(), span()),
      0,
      null,
    ],
    ['a column header', el('th', { role: 'columnheader' }, span(), span()), 0, 'not_meaningful'],
    [
      'a sortable column header, clickable but still a piece of its header row',
      el('div', { role: 'columnheader', style: { cursor: 'pointer' } }, span(), span()),
      0,
      'not_meaningful',
    ],
    [
      'a clickable row header',
      el('th', { role: 'rowheader', style: { cursor: 'pointer' } }, span(), span()),
      0,
      'not_meaningful',
    ],
    [
      'the face filling a button',
      el(
        'button',
        { role: 'button', rect: square },
        el('div', { rect: square, style: paint }, span(), span()),
      ),
      1,
      'not_meaningful',
    ],
    [
      'the same box filling a list item',
      el('li', { role: 'listitem', rect: square }, el('div', { rect: square, style: paint }, span(), span())),
      1,
      null,
    ],
    ['a painted empty box (a divider)', el('div', { style: paint }), 0, 'not_meaningful'],
    ['a framed image', el('img', { role: 'img', style: box }), 0, 'not_meaningful'],
    // An empty box is decoration unless it shows a picture or its author names it an indicator.
    [
      'a status dot its class names a badge',
      el('span', { rect: [0, 0, 8, 8], classes: ['badge', 'bg-red'], style: paint }),
      0,
      null,
    ],
    // A round painted dot beside words is an indicator; on a chip, or in a run of dots, decoration.
    [
      'a status dot beside its word',
      el('td', { role: 'cell', text: 'Active' }, el('span', { rect: [0, 0, 8, 8], style: dot })),
      1,
      null,
    ],
    [
      'a status dot beside a label span',
      el('div', {}, el('span', { rect: [0, 0, 8, 8], style: dot }), el('span', { text: 'Online' })),
      1,
      null,
    ],
    [
      'a dot on a painted chip: the chip’s face',
      el('span', { text: 'Bug', style: paint }, el('span', { rect: [0, 0, 8, 8], style: dot })),
      1,
      'not_meaningful',
    ],
    [
      'a dot of a pager: no words beside it',
      el('div', {}, ...times(3, el('span', { rect: [0, 0, 8, 8], style: dot }))),
      1,
      'not_meaningful',
    ],
    [
      'a square painted mark beside words (a legend swatch)',
      el('div', { text: 'Sales' }, el('span', { rect: [0, 0, 8, 8], style: paint })),
      1,
      'not_meaningful',
    ],
    [
      'a round painted box too big to be a dot',
      el('div', { text: 'Sales' }, el('span', { rect: [0, 0, 24, 24], style: dot })),
      1,
      'not_meaningful',
    ],
    // An empty box where the pointer starts, of a size to hit, is a control drawn in CSS.
    [
      'an empty label where the pointer starts (a checkbox its ::before draws)',
      el(
        'div',
        {},
        el('label', { rect: [0, 0, 29, 22], style: { padding: [0, 0, 0, 28], cursor: 'pointer' } }),
      ),
      1,
      null,
    ],
    [
      'a painted empty box where the pointer starts (a toggle)',
      el('div', {}, el('span', { rect: [0, 0, 36, 20], style: { ...paint, cursor: 'pointer' } })),
      1,
      null,
    ],
    [
      'a thin bar where the pointer starts (a bar of a clickable chart)',
      el('div', {}, el('div', { rect: [0, 0, 4, 40], style: { ...paint, cursor: 'pointer' } })),
      1,
      'not_meaningful',
    ],
    [
      'an empty label where the pointer is inherited',
      el(
        'div',
        { style: { cursor: 'pointer' } },
        el('label', { rect: [0, 0, 29, 22], style: { padding: [0, 0, 0, 28], cursor: 'pointer' } }),
      ),
      1,
      'not_meaningful',
    ],
    [
      'a round background picture (an avatar drawn as a span)',
      el('span', { rect: square, style: { backgroundImage: 'url', borderRadius: 'pill' } }),
      0,
      null,
    ],
    [
      'a square background picture (a flag, an icon sprite)',
      el('span', { rect: [0, 0, 20, 16], style: { backgroundImage: 'url' } }),
      0,
      'not_meaningful',
    ],
    // A tile an icon is set in, with nothing to click, is how the icon is drawn.
    [
      'a painted tile around one icon',
      el('div', { rect: [0, 0, 62, 62], style: paint }, el('svg', { leaf: 'svg', rect: [19, 19, 24, 24] })),
      0,
      'not_meaningful',
    ],
    [
      'the same tile where the pointer starts (a custom checkbox)',
      el(
        'span',
        { rect: [0, 0, 20, 20], style: { ...paint, cursor: 'pointer' } },
        el('svg', { leaf: 'svg', rect: [2, 2, 16, 16] }),
      ),
      0,
      null,
    ],
    [
      'a tile around an icon and a word',
      el(
        'div',
        { rect: [0, 0, 62, 62], style: paint, text: 'Files' },
        el('svg', { leaf: 'svg', rect: [19, 4, 24, 24] }),
      ),
      0,
      null,
    ],
    // A line of words styled span by span is text; padding before it is an indent.
    [
      'an indented code line',
      el(
        'div',
        { style: { padding: [0, 0, 0, 20] } },
        inline('span', 'function'),
        inline('span', 'MyButton'),
        el('br', {}),
      ),
      0,
      'plain_text',
    ],
    [
      'a painted line of words (a callout bar)',
      el('div', { style: paint }, inline('span', 'Heads up:'), inline('span', 'read this first')),
      0,
      null,
    ],
    [
      'a list item of words keeps its meaning',
      el('li', { role: 'listitem', style: box }, inline('span', 'Home'), inline('span', 'page')),
      0,
      null,
    ],
    [
      'a round image (an avatar)',
      el('img', { role: 'img', style: { ...box, borderRadius: 'pill' } }),
      0,
      null,
    ],
    // A link that is a heading's whole text is the heading's typography.
    [
      'a link filling a heading',
      el(
        'h3',
        { rect: [0, 0, 100, 20] },
        el('a', { role: 'link', text: 'Title', rect: [0, 0, 100, 20], style: { display: 'block' } }),
      ),
      1,
      'plain_text',
    ],
    [
      'a link filling a heading through a bare span',
      el(
        'h3',
        { rect: [0, 0, 100, 20] },
        el(
          'span',
          { rect: [0, 0, 100, 20] },
          el('a', { role: 'link', text: 'Title', rect: [0, 0, 100, 20], style: { display: 'block' } }),
        ),
      ),
      2,
      'plain_text',
    ],
  ])('%s → %s', (_, spec, id, verdict) => {
    expect(judgeAt(spec, id)).toBe(verdict);
  });
});
