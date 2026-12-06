import type { NodeRecord } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { buildNodes, el, type ElementSpec } from '../testing/snapshot-builder';
import { buildLogicalTree } from '../tree/logical-tree';
import { buildSnapshotTree } from '../tree/snapshot-tree';
import { NO_ARRANGEMENT, arrangementOf, arrangementSimilarity } from './arrangement';

type Rect = NodeRecord['rect'];

/** The arrangement of the root of `spec`. */
const arrangement = (spec: ElementSpec) =>
  arrangementOf(buildLogicalTree(buildSnapshotTree(buildNodes(spec)), 1), 0);

const box = (rect: Rect, ...children: ElementSpec[]) => el('div', { rect }, ...children);
const image = (rect: Rect) => el('img', { role: 'img', rect });
const text = (rect: Rect) => el('h3', { rect, text: 'Title' });

describe('arrangementOf', () => {
  it('reads an image beside the text as a row with the media at the start', () => {
    expect(arrangement(box([0, 0, 300, 100], image([0, 0, 100, 100]), text([110, 0, 190, 40])))).toEqual({
      flow: 'row',
      media: 'start',
    });
  });

  it('reads an image above the text as a column with the media on top', () => {
    expect(arrangement(box([0, 0, 300, 200], image([0, 0, 300, 150]), text([0, 160, 300, 40])))).toEqual({
      flow: 'column',
      media: 'top',
    });
  });

  it('reads children both beside and below each other as a grid', () => {
    const cell = (x: number, y: number) => text([x, y, 100, 40]);
    expect(arrangement(box([0, 0, 200, 80], cell(0, 0), cell(100, 0), cell(0, 40))).flow).toBe('grid');
  });

  it('reads an image filling the box as behind the text, and overlapping boxes as no flow', () => {
    expect(arrangement(box([0, 0, 300, 200], image([0, 0, 300, 200]), text([20, 150, 260, 40])))).toEqual({
      flow: null,
      media: 'behind',
    });
  });

  it('places no media for an icon-sized image, and no flow for a single child', () => {
    expect(arrangement(box([0, 0, 300, 100], box([0, 0, 300, 100], image([0, 0, 16, 16]))))).toEqual(
      NO_ARRANGEMENT,
    );
  });

  it('finds the largest image anywhere below the box', () => {
    const media = box([0, 0, 300, 150], image([0, 0, 300, 150]));
    expect(arrangement(box([0, 0, 300, 200], media, text([0, 160, 300, 40]))).media).toBe('top');
  });
});

describe('arrangementSimilarity', () => {
  it('is unknown when neither side shows a flow or an image', () => {
    expect(arrangementSimilarity(NO_ARRANGEMENT, NO_ARRANGEMENT)).toBeNull();
  });

  it('is the share of the facts either side shows that both agree on', () => {
    const card = { flow: 'column', media: 'top' } as const;
    expect(arrangementSimilarity(card, card)).toBe(1);
    expect(arrangementSimilarity(card, { flow: 'row', media: 'top' })).toBe(0.5);
    expect(arrangementSimilarity(card, { flow: 'row', media: 'start' })).toBe(0);
    expect(arrangementSimilarity({ flow: 'column', media: 'none' }, NO_ARRANGEMENT)).toBe(0);
  });
});
