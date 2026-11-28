import { describe, expect, it } from 'vitest';
import { subtreeHash, tokenHash } from './hash';

/** A tiny tree notation for tests: [tag, children] or [tag, children, leaf]. */
type Tree = [tag: string, children: Tree[], leaf?: string];
const hashOf = ([tag, children, leaf]: Tree): number =>
  subtreeHash(tokenHash(tag, null, leaf ?? null), children.map(hashOf));

const card = (extraChild?: Tree): Tree => [
  'article',
  [['img', [], 'img'], ['h3', [], 'text'], ['span', [], 'text'], ...(extraChild ? [extraChild] : [])],
];

describe('structural hash', () => {
  it('is a deterministic unsigned 32-bit integer', () => {
    const hash = hashOf(card());
    expect(hash).toBe(hashOf(card()));
    expect(Number.isInteger(hash) && hash >= 0 && hash < 2 ** 32).toBe(true);
  });

  it('separates tag, role and leaf kind', () => {
    const hashes = [
      tokenHash('div', null, null),
      tokenHash('span', null, null),
      tokenHash('div', 'button', null),
      tokenHash('div', null, 'text'),
    ];
    expect(new Set(hashes).size).toBe(4);
  });

  it('does not run field values together: "ab|c" differs from "a|bc"', () => {
    expect(tokenHash('ab', 'c', null)).not.toBe(tokenHash('a', 'bc', null));
  });

  it('changes when a child is added', () => {
    expect(hashOf(card(['button', [], 'text']))).not.toBe(hashOf(card()));
  });

  it('depends on child order', () => {
    const a: Tree = [
      'div',
      [
        ['img', [], 'img'],
        ['p', [], 'text'],
      ],
    ];
    const b: Tree = [
      'div',
      [
        ['p', [], 'text'],
        ['img', [], 'img'],
      ],
    ];
    expect(hashOf(a)).not.toBe(hashOf(b));
  });

  it('depends on depth: a child is not the same as a grandchild', () => {
    const flat: Tree = ['div', [['span', []]]];
    const nested: Tree = ['div', [['div', [['span', []]]]]];
    expect(hashOf(flat)).not.toBe(hashOf(nested));
  });

  it('tells an empty element from one with an empty child', () => {
    expect(hashOf(['div', []])).not.toBe(hashOf(['div', [['div', []]]]));
  });
});
