import type { NodeRecord, StyleVector } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { analyzeSnapshot } from '../analyze';
import { DEFAULT_SETTINGS } from '../config';
import { buildNodes, buildSnapshot, el, times, type ElementSpec } from '../testing/snapshot-builder';
import { buildLogicalTree } from '../tree/logical-tree';
import { buildSnapshotTree } from '../tree/snapshot-tree';
import { selectCandidates } from './select';

const ROW: NodeRecord['rect'] = [0, 0, 280, 40];
const LINK: NodeRecord['rect'] = [16, 10, 60, 20];
const padded: Partial<StyleVector> = { padding: [8, 16, 8, 16] };
const painted: Partial<StyleVector> = { ...padded, backgroundColor: 'rgb(240, 240, 240)' };
const divider: Partial<StyleVector> = { ...padded, borderStyle: 'solid', borderWidth: [0, 0, 1, 0] };

const link = (text = 'Pricing', props: Partial<ElementSpec> = {}) =>
  el('a', { role: 'link', text, rect: LINK, style: { display: 'inline' }, ...props });
const item = (props: Partial<ElementSpec>, ...children: ElementSpec[]) =>
  el('li', { role: 'listitem', rect: ROW, style: padded, ...props }, ...children);

/** Tags of the candidates selected in `root`, in document order. */
function candidateTags(root: ElementSpec): string[] {
  const nodes = buildNodes(root);
  const logical = buildLogicalTree(buildSnapshotTree(nodes), DEFAULT_SETTINGS.wrapperRectTolerancePx);
  return selectCandidates(logical, DEFAULT_SETTINGS).candidates.map((id) => nodes[id]?.tag ?? '?');
}

describe('tightest box (docs/labelling.md: the link, not a bigger unpainted li)', () => {
  it('reports the link, not the padded list item around it', () => {
    expect(candidateTags(item({}, link()))).toEqual(['a']);
  });

  it('reports a painted link smaller than its list item', () => {
    const boxed = link('Pricing', { style: { backgroundColor: 'rgb(0, 0, 0)', padding: [4, 8, 4, 8] } });
    expect(candidateTags(item({}, boxed))).toEqual(['a']);
  });

  it('walks a chain of frames down to the link, and lists no frame of the chain', () => {
    const span = el('span', { rect: [8, 4, 120, 32], style: padded }, link());
    expect(candidateTags(item({}, span))).toEqual(['a']);
  });

  it('reports a button in a bare grid cell bigger than it once, not twice', () => {
    const button = el('button', { role: 'button', text: 'Buy', rect: [8, 8, 80, 32] });
    expect(candidateTags(el('div', { rect: [0, 0, 200, 60], style: padded }, button))).toEqual(['button']);
  });

  describe('keeps the wrapper', () => {
    it.each<readonly [string, ElementSpec]>([
      ['a painted list item: it is the row’s box', item({ style: painted }, link())],
      ['a list item with a divider under it: the border paints the row', item({ style: divider }, link())],
      ['a list item with two links: the item holds both', item({}, link('Docs'), link('API'))],
      [
        'a list item whose sub-list makes it the row’s box',
        item({}, link('Guides'), el('ul', { role: 'list' }, ...times(2, item({}, link('Step'))))),
      ],
      [
        'a list item filled by an unpainted link: one box, labelled on either',
        item({}, link('Pricing', { rect: ROW })),
      ],
      [
        'a list item filled by a painted link: still one box (a sidebar row, a page number)',
        item({ style: {} }, link('2', { rect: ROW, style: { backgroundColor: 'rgb(0, 0, 0)' } })),
      ],
      ['a list item with words of its own beside the link', item({ text: 'New:' }, link())],
      [
        'an article around one link: the author declares the unit',
        el('article', { role: 'article', rect: ROW, style: padded }, link()),
      ],
      [
        'a wrapper whose class names an indicator',
        el('div', { classes: ['status-badge'], rect: ROW, style: padded }, link()),
      ],
    ])('%s', (_, root) => {
      expect(candidateTags(root)[0]).toBe(root.tag);
    });

    it('around a child that shows nothing (a CSS-drawn bar)', () => {
      const bar = el('div', { rect: [8, 8, 100, 4], style: { backgroundColor: 'rgb(0, 0, 0)' } });
      expect(candidateTags(item({}, bar))).toEqual(['li']);
    });
  });

  it('counts the frame as not meaningful, so every logical node is a candidate or a rejection', () => {
    const root = el('ul', { role: 'list', rect: [0, 0, 280, 200] }, ...times(3, item({}, link())));
    const logical = buildLogicalTree(
      buildSnapshotTree(buildNodes(root)),
      DEFAULT_SETTINGS.wrapperRectTolerancePx,
    );
    const { candidates, rejected } = selectCandidates(logical, DEFAULT_SETTINGS);
    const total = candidates.length + Object.values(rejected).reduce((sum, n) => sum + n, 0);
    expect(total).toBe(logical.nodes.length);
  });

  it('gives the component the links’ boxes and the links’ words', () => {
    const footer = el(
      'footer',
      { role: 'contentinfo', rect: [0, 0, 1440, 300] },
      el(
        'ul',
        { role: 'list', rect: [0, 0, 280, 200] },
        ...['Pricing', 'Docs', 'Blog'].map((t) => item({}, link(t))),
      ),
    );
    const snapshot = buildSnapshot(el('body', { rect: [0, 0, 1440, 900] }, footer));
    const links = analyzeSnapshot(snapshot).components.find((c) => c.tag === 'a');
    expect(links?.instanceCount).toBe(3);
    expect(links?.instances.every((id) => snapshot.nodes[id]?.tag === 'a')).toBe(true);
  });
});
