import { describe, expect, it } from 'vitest';
import { highlightClearOperation, highlightOperation, measureOperation, pageChangedOperation } from './page';

describe('page operation wire formats', () => {
  it('accepts a highlight of one layer with coloured groups', () => {
    const start = {
      type: 'highlight.start',
      requestId: 'r1',
      payload: { scanId: 's1', layer: 'focus', groups: [{ colour: '#3366ff', nodes: [4, 9] }] },
    };
    expect(highlightOperation.toHandler.parse(start)).toEqual(start);
  });

  it('rejects colours that are not lower-case #rrggbb, so the overlay never parses CSS from the wire', () => {
    for (const colour of ['red', '#36f', '#3366FF', 'rgb(0 0 0)']) {
      const payload = { scanId: 's1', layer: 'xray', groups: [{ colour, nodes: [1] }] };
      expect(
        highlightOperation.toHandler.safeParse({ type: 'highlight.start', requestId: 'r', payload }).success,
      ).toBe(false);
    }
  });

  it('gives highlight.clear its own message types, distinct from highlight', () => {
    const clear = { type: 'highlight.clear.start', requestId: 'r1', payload: {} };
    expect(highlightClearOperation.toHandler.parse(clear)).toEqual(clear);
    expect(highlightOperation.toHandler.safeParse(clear).success).toBe(false);
  });

  it('returns one rect per measured node, null for a node no longer on the page', () => {
    const done = { type: 'measure.done', requestId: 'r1', payload: { rects: [[0, 10, 200, 40], null] } };
    expect(measureOperation.toCaller.parse(done)).toEqual(done);
  });

  it('reports page changes as progress with a ratio between 0 and 1', () => {
    const progress = (mutatedRatio: number) => ({
      type: 'page.changed.progress',
      requestId: 'r1',
      payload: { mutatedRatio, mutatedNodes: 3 },
    });
    expect(pageChangedOperation.toCaller.safeParse(progress(0.25)).success).toBe(true);
    expect(pageChangedOperation.toCaller.safeParse(progress(1.5)).success).toBe(false);
  });
});
