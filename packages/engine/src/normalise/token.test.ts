import { describe, expect, it } from 'vitest';
import { buildNodes, el } from '../testing/snapshot-builder';
import { nodeLabel, nodeToken } from './token';

const node = (spec: Parameters<typeof el>[1] & { tag?: string }) => {
  const [record] = buildNodes(el(spec.tag ?? 'div', spec));
  if (!record) throw new Error('no node');
  return record;
};

describe('nodeToken', () => {
  it.each([
    ['a flex column container', { style: { display: 'flex-col' } }, 'div|-|flex-col|-'],
    [
      'an image (its display says nothing)',
      { tag: 'img', role: 'img', style: { display: 'inline' } },
      'img|img|-|img',
    ],
    [
      'a text button',
      { tag: 'button', role: 'button', text: 'Buy', style: { display: 'inline-flex-row' } },
      'button|button|inline-flex-row|text',
    ],
    ['a node pass 2 did not style', { style: null }, 'div|-|?|-'],
  ] as const)('encodes %s', (_, spec, token) => {
    expect(nodeToken(node(spec))).toBe(token);
  });

  it('ignores text, classes, attribute values and scope ids', () => {
    const plain = node({ tag: 'a', role: 'link', text: 'Home' });
    const busy = node({
      tag: 'a',
      role: 'link',
      text: 'A much longer link text',
      classes: ['nav-link', 'is-active'],
      attrs: { href: 'https://example.test/elsewhere', 'aria-label': 'Elsewhere' },
      scope: ['data-v-7ba5bd90'],
    });
    expect(nodeToken(busy)).toBe(nodeToken(plain));
  });
});

describe('nodeLabel', () => {
  it.each([
    ['a plain tag', { tag: 'h3', role: 'heading' }, 'h3'],
    ['a role the tag implies', { tag: 'li', role: 'listitem' }, 'li'],
    ['a conditional implicit role', { tag: 'a', role: 'link' }, 'a'],
    ['an explicit role on a generic tag', { tag: 'div', role: 'button' }, 'div[role=button]'],
    ['an explicit role overriding the implicit one', { tag: 'a', role: 'tab' }, 'a[role=tab]'],
    ['a price', { tag: 'span', text: { kind: 'price', len: 6 } }, 'span[price]'],
    ['short text, which says nothing', { tag: 'span', text: 'Hello' }, 'span'],
  ] as const)('shows %s', (_, spec, label) => {
    expect(nodeLabel(node(spec))).toBe(label);
  });
});
