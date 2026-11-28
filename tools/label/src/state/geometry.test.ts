import { describe, expect, it } from 'vitest';
import type { NodeBox, Rect } from '../../shared/protocol';
import { areaBetween, boxesAt, selectInArea } from './geometry';

const box = (node: number, rect: Rect, tag = 'div', classes: string[] = []): NodeBox => ({
  node,
  rect,
  tag,
  classes,
  descriptor: tag,
  text: null,
  candidate: true,
});

// Largest first, as the server sends them: a grid holding two cards, each with a button.
const grid = box(1, [0, 0, 400, 200], 'ul');
const cardA = box(2, [0, 0, 200, 200], 'li', ['card']);
const cardB = box(5, [200, 0, 200, 200], 'li', ['card']);
const buttonA = box(3, [10, 150, 80, 30], 'button', ['btn']);
const buttonB = box(6, [210, 150, 80, 30], 'button', ['btn']);
const empty = box(9, [50, 50, 0, 0]);
const boxes = [grid, cardA, cardB, buttonA, buttonB, empty];

describe('hit-testing', () => {
  it('lists the boxes under a point smallest first', () => {
    expect(boxesAt(boxes, 20, 160).map((b) => b.node)).toEqual([3, 2, 1]);
    expect(boxesAt(boxes, 500, 500)).toEqual([]);
  });

  it('never picks a box with no area', () => {
    expect(boxesAt(boxes, 50, 50).map((b) => b.node)).toEqual([2, 1]);
  });
});

describe('box-select', () => {
  it('picks the outermost boxes inside the area when nothing is anchored', () => {
    expect(selectInArea(boxes, [0, 0, 400, 200], null).map((b) => b.node)).toEqual([1]);
    expect(selectInArea(boxes, [0, 0, 400, 190], null).map((b) => b.node)).toEqual([3, 6]);
  });

  it('picks boxes like the anchor: same tag and classes', () => {
    expect(selectInArea(boxes, [0, 0, 400, 200], buttonA).map((b) => b.node)).toEqual([3, 6]);
    expect(selectInArea(boxes, [0, 0, 400, 200], cardA).map((b) => b.node)).toEqual([2, 5]);
  });

  it('builds the area from corners dragged in any direction', () => {
    expect(areaBetween(300, 200, 100, 50)).toEqual([100, 50, 200, 150]);
  });
});
