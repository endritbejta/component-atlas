// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { extractScopeIds } from './scope';

const element = (html: string): Element => {
  document.body.innerHTML = html;
  const first = document.body.firstElementChild;
  if (!first) throw new Error('no element in test markup');
  return first;
};

describe('extractScopeIds', () => {
  it('reads Vue scoped-style attributes', () => {
    expect(extractScopeIds(element('<div data-v-7ba5bd90 class="card"></div>'))).toEqual(['data-v-7ba5bd90']);
  });

  it('reads Angular content and host attributes', () => {
    const host = element('<app-card _nghost-ng-c123 _ngcontent-ng-c456></app-card>');
    expect(extractScopeIds(host)).toEqual(['_ngcontent-ng-c456', '_nghost-ng-c123']);
  });

  it('reads Svelte and styled-components classes', () => {
    const node = element('<a class="link svelte-1a2b3c sc-bdfBwQ jRrXgq"></a>');
    expect(extractScopeIds(node)).toEqual(['sc-bdfBwQ', 'svelte-1a2b3c']);
  });

  it('ignores look-alikes: ordinary data attributes and utility classes', () => {
    const node = element('<div data-variant="primary" data-v="x" class="sc-x svelte btn sc"></div>');
    expect(extractScopeIds(node)).toEqual([]);
  });

  it('returns sorted, de-duplicated ids so output does not depend on attribute order', () => {
    const a = element('<div data-v-aaaaaa class="svelte-zzzz1 svelte-zzzz1"></div>');
    expect(extractScopeIds(a)).toEqual(['data-v-aaaaaa', 'svelte-zzzz1']);
  });
});
