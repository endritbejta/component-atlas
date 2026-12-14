import type { NodeRecord } from '@component-atlas/schema';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PAGE } from '../testing/arbitraries';
import { buildNodes, el } from '../testing/snapshot-builder';
import { buildSnapshotTree, type SnapshotTree } from '../tree/snapshot-tree';
import {
  holdsWords,
  isInLinkRun,
  isInsideTextEntry,
  isTextLine,
  lineTextLength,
  surroundingTextLength,
} from './text-flow';

const PHRASING = new Set(
  'a abbr b bdi bdo cite code data del dfn em i ins kbd mark q s samp small span strong sub sup time u var'.split(
    ' ',
  ),
);
const inlineLevel = (node: NodeRecord) =>
  node.style ? node.style.display === 'inline' : PHRASING.has(node.tag);
const inlinePhrasing = (node: NodeRecord) => PHRASING.has(node.tag) && inlineLevel(node);

/** The walk the index replaced: the block's line text, leaving out `skip`'s subtree, read afresh each time. */
function referenceSurrounding(tree: SnapshotTree, id: number): number {
  const node = tree.nodes[id];
  if (!node || !inlinePhrasing(node)) return 0;
  let block = tree.nodes[node.parent];
  while (block && inlineLevel(block)) block = tree.nodes[block.parent];
  if (!block) return 0;
  let total = 0;
  const stack = [block.id];
  while (stack.length > 0) {
    const at = stack.pop() ?? block.id;
    total += tree.nodes[at]?.text.len ?? 0;
    for (const child of tree.children[at] ?? []) {
      const kid = tree.nodes[child];
      if (child !== id && kid && inlinePhrasing(kid)) stack.push(child);
    }
  }
  return total;
}

const inline = (tag: string, text = '', ...children: ReturnType<typeof el>[]) =>
  el(tag, { text, style: { display: 'inline' } }, ...children);

describe('isInLinkRun', () => {
  const link = (text: string) => el('a', { role: 'link', text, style: { display: 'inline' } });
  /** A block whose line is `parts`: strings are its own text between them, in one text node of the block. */
  const line = (between: string, ...links: string[]) =>
    buildSnapshotTree(
      buildNodes(el('div', { text: between }, inline('span', '', ...links.map((text) => link(text))))),
    );

  it('finds links with nothing but separators between them: a navigation set as text', () => {
    // `new | past | comments`: two gaps of ` | `, 6 characters, 3 per gap.
    const tree = line(' |  | ', 'new', 'past', 'comments');
    expect([2, 3, 4].map((id) => isInLinkRun(tree, id))).toEqual([true, true, true]);
  });

  it('counts a link inside other phrasing (the site name in bold) as one of the run', () => {
    const tree = buildSnapshotTree(
      buildNodes(el('div', { text: ' |  | ' }, inline('b', '', link('Site')), link('new'), link('past'))),
    );
    expect(isInLinkRun(tree, 2)).toBe(true);
    expect(isInLinkRun(tree, 3)).toBe(true);
  });

  it('needs LINK_RUN_MIN_LINKS links: a headline and its source are a line of type', () => {
    expect(isInLinkRun(line(' ()', 'Title', 'example.com'), 2)).toBe(false);
  });

  it('reads a word between links as a sentence', () => {
    expect(isInLinkRun(line(' and  or ', 'Terms', 'Privacy', 'Cookies'), 2)).toBe(false);
  });

  it('never applies to a non-link or a link laid out as a block', () => {
    const tree = buildSnapshotTree(
      buildNodes(
        el(
          'div',
          { text: ' |  | ' },
          inline('em', 'a'),
          el('a', { role: 'link', text: 'b', style: { display: 'block' } }),
          link('c'),
          link('d'),
        ),
      ),
    );
    expect(isInLinkRun(tree, 1)).toBe(false);
    expect(isInLinkRun(tree, 2)).toBe(false);
  });
});

describe('surroundingTextLength', () => {
  it('counts the rest of the line, words nested in other words included', () => {
    const tree = buildSnapshotTree(
      buildNodes(el('p', { text: 'Call ' }, inline('code', 'len'), inline('em', '', inline('a', 'docs')))),
    );
    // p "Call " (5) + code "len" (3) + a "docs" (4): the link shares its line with 8 characters.
    expect(surroundingTextLength(tree, 3)).toBe(8);
    expect(surroundingTextLength(tree, 1)).toBe(9);
    expect(lineTextLength(tree, 0)).toBe(12);
  });

  it('keeps an element reached through an inline non-phrasing parent out of the line it cannot reach', () => {
    const tree = buildSnapshotTree(
      buildNodes(el('div', { text: 'Pick' }, inline('label', '', inline('span', 'one')))),
    );
    // The label is inline but not phrasing: line text stops there, so all of the div's own text surrounds the span.
    expect(surroundingTextLength(tree, 2)).toBe(4);
  });

  it('agrees with the walk it replaced on every node of random pages', () => {
    fc.assert(
      fc.property(PAGE, (snapshot) => {
        const tree = buildSnapshotTree(snapshot.nodes);
        for (const node of snapshot.nodes)
          expect(surroundingTextLength(tree, node.id)).toBe(referenceSurrounding(tree, node.id));
      }),
      { numRuns: 200 },
    );
  });
});

describe('isTextLine', () => {
  const word = (text: string) => el('span', { text, style: { display: 'inline' } });
  const line = (...children: Parameters<typeof el>[2][]) =>
    isTextLine(buildSnapshotTree(buildNodes(el('div', {}, ...children))), 0);

  it('reads a block of inline words and line breaks as one line of text: a code editor line', () => {
    expect(line(word('function'), word('MyButton'), word('('), el('br', {}))).toBe(true);
  });

  it('reads a block of line breaks alone as a blank line', () => {
    expect(line(el('br', {}))).toBe(true);
  });

  it('is not a line when a word is a link: a block of text and links is a paragraph or a footer', () => {
    expect(
      line(word('© 2026'), el('a', { role: 'link', text: 'Privacy', style: { display: 'inline' } })),
    ).toBe(false);
  });

  it('is not a line when a child is laid out as a block or is a graphic', () => {
    expect(line(word('Inbox'), el('span', { text: '3', style: { display: 'block' } }))).toBe(false);
    expect(line(word('Inbox'), el('svg', { leaf: 'svg' }))).toBe(false);
  });

  it('is not a line with no text: empty phrasing (icon glyphs) are parts', () => {
    expect(line(el('i', { style: { display: 'inline' } }), el('i', { style: { display: 'inline' } }))).toBe(
      false,
    );
    expect(isTextLine(buildSnapshotTree(buildNodes(el('div', {}))), 0)).toBe(false);
  });
});

describe('holdsWords', () => {
  const tree = (root: Parameters<typeof buildNodes>[0]) => buildSnapshotTree(buildNodes(root));

  it('finds words on the element’s own lines and in a child that holds text', () => {
    expect(holdsWords(tree(el('td', { text: 'Active' }, el('span'))), 0)).toBe(true);
    expect(
      holdsWords(
        tree(el('div', {}, el('span'), el('span', { text: 'Online', style: { display: 'block' } }))),
        0,
      ),
    ).toBe(true);
  });

  it('finds none in a run of empty boxes, or words only deeper down', () => {
    expect(holdsWords(tree(el('div', {}, el('span'), el('span'))), 0)).toBe(false);
    expect(holdsWords(tree(el('div', {}, el('div', {}, el('div', { text: 'Deep' })))), 0)).toBe(false);
  });
});

describe('isInsideTextEntry', () => {
  it('marks everything below an editable text box or a textarea, at any depth, and nothing else', () => {
    const tree = buildSnapshotTree(
      buildNodes(
        el(
          'div',
          {},
          el('div', { role: 'textbox' }, el('div', {}, inline('span', 'const'))),
          el('textarea', {}, el('span', { text: 'draft' })),
          el('div', {}, inline('span', 'prose')),
        ),
      ),
    );
    // Pre-order ids: 0 root, 1 textbox, 2 line, 3 token, 4 textarea, 5 its span, 6 div, 7 span.
    expect(tree.nodes.map((node) => isInsideTextEntry(tree, node.id))).toEqual([
      false,
      false,
      true,
      true,
      false,
      true,
      false,
      false,
    ]);
  });
});
