// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { countElements } from './count-elements';

function byId(root: Document | ShadowRoot, id: string): Element {
  const element = root.getElementById(id);
  if (!element) throw new Error(`#${id} is missing from the test markup`);
  return element;
}

function runToEnd<T, R>(generator: Generator<T, R>): { yielded: T[]; result: R } {
  const yielded: T[] = [];
  for (;;) {
    const step = generator.next();
    if (step.done) return { yielded, result: step.value };
    yielded.push(step.value);
  }
}

describe('countElements', () => {
  it('counts every element in the document, including <html>, <head> and <body>', () => {
    document.body.innerHTML = '<ul><li>a</li><li>b</li></ul>';

    const { result } = runToEnd(countElements(document, 1000));

    expect(result).toEqual({ elementCount: 6, shadowRootCount: 0 });
  });

  it('descends into open shadow roots, nested ones included, but not closed ones', () => {
    document.body.innerHTML = '<div id="open"></div><div id="closed"></div>';
    const open = byId(document, 'open').attachShadow({ mode: 'open' });
    open.innerHTML = '<span></span><p id="inner"></p>';
    byId(open, 'inner').attachShadow({ mode: 'open' }).innerHTML = '<b></b>';
    byId(document, 'closed').attachShadow({ mode: 'closed' }).innerHTML = '<i></i><i></i>';

    const { result } = runToEnd(countElements(document, 1000));

    // html, head, body, 2 divs = 5; open root: span, p = 2; nested root: b = 1
    expect(result).toEqual({ elementCount: 8, shadowRootCount: 2 });
  });

  it('pauses every `chunkSize` elements with the running count', () => {
    document.body.innerHTML = '<i></i>'.repeat(7); // + html, head, body = 10

    const { yielded, result } = runToEnd(countElements(document, 4));

    expect(yielded).toEqual([4, 8]);
    expect(result.elementCount).toBe(10);
  });
});
