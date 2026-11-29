// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_RUN_LENGTH } from './config';
import { structuralHash } from './extract';
import { openShadowRootsOnly } from './host';
import { extractStructure, type Structure } from './structure/walk';

const host = { resolveShadowRoot: openShadowRootsOnly };

function walkDocument(): Structure {
  const work = extractStructure(document, {
    redactText: false,
    maxElements: 60_000,
    resolveShadowRoot: openShadowRootsOnly,
  });
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('structuralHash', () => {
  it('gives every node of a scan the hash the scan gave it', () => {
    document.body.innerHTML = `
      <header><nav><a href="/">Home</a><a href="/shop">Shop</a></nav></header>
      <main>
        <article class="card"><header><h3>Title</h3></header><p>Price <b>€10</b></p><svg><path d="M0"/></svg></article>
        <article class="card"><header><h3>Other</h3></header><p>Price <b>€12</b></p><svg><path d="M0"/></svg></article>
        <div style="display: contents"><span>a</span><span>b</span></div>
        <ul>${'<li><a href="#">x</a></li>'.repeat(MAX_RUN_LENGTH + 5)}</ul>
        <x-widget></x-widget>
        <footer>Inside main, so no contentinfo role</footer>
      </main>`;
    document
      .querySelector('x-widget')
      ?.attachShadow({ mode: 'open' })
      .append(document.createElement('button'));

    const { elements, hashes } = walkDocument();

    const mismatches = elements.filter((element, id) => structuralHash(element, host) !== hashes[id]);
    expect(mismatches).toEqual([]);
    expect(elements.length).toBeGreaterThan(MAX_RUN_LENGTH);
  });

  it('ignores text content and classes, like the scan', () => {
    document.body.innerHTML = '<div class="a"><h3>One</h3></div><div class="b"><h3>Two, longer</h3></div>';
    const [first, second] = document.querySelectorAll('div');
    if (!first || !second) throw new Error('fixture');

    expect(structuralHash(first, host)).toBe(structuralHash(second, host));
  });

  it('changes when the structure under the element changes', () => {
    document.body.innerHTML = '<div><h3>Title</h3></div>';
    const card = document.querySelector('div');
    if (!card) throw new Error('fixture');
    const before = structuralHash(card, host);

    card.append(document.createElement('button'));

    expect(structuralHash(card, host)).not.toBe(before);
  });

  it('keeps the root’s landmark role decided by the sectioning elements above it', () => {
    document.body.innerHTML = '<article><footer><p>x</p></footer></article><footer><p>x</p></footer>';
    const [inArticle, pageFooter] = document.querySelectorAll('footer');
    if (!inArticle || !pageFooter) throw new Error('fixture');

    // Same markup, but only the page footer is a contentinfo landmark.
    expect(structuralHash(inArticle, host)).not.toBe(structuralHash(pageFooter, host));
  });
});
