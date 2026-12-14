import { describe, expect, it } from 'vitest';
import { NO_ARRANGEMENT } from '../fingerprint/arrangement';
import type { Candidate } from '../fingerprint/fingerprint';
import { buildExactAtoms } from './exact-atoms';

const candidate = (node: number, shapeHash: string, overrides: Partial<Candidate> = {}): Candidate => ({
  node,
  outer: node,
  tag: 'div',
  role: null,
  landmark: false,
  atomic: null,
  context: 'ul',
  parent: -1,
  shapeHash,
  styleSignature: 'bg:none',
  shingles: [],
  descriptor: 'div',
  classes: { tokens: [], modifiers: [], scopes: [] },
  omittedRepeats: 0,
  arrangement: NO_ARRANGEMENT,
  ...overrides,
});

describe('buildExactAtoms', () => {
  it('groups candidates by shape hash and style signature', () => {
    const atoms = buildExactAtoms([
      candidate(1, 'aaaa'),
      candidate(2, 'aaaa'),
      candidate(3, 'aaaa', { styleSignature: 'bg:fff' }),
      candidate(4, 'aaaa', { styleSignature: 'bg:fff' }),
      candidate(5, 'bbbb'),
    ]);
    expect(atoms.map((atom) => atom.members.map((m) => m.node))).toEqual([[3, 4], [1, 2], [5]]);
  });

  it('keeps singletons: clustering may still merge them, and the keep rule runs on components', () => {
    const atoms = buildExactAtoms([
      candidate(1, 'nav0', { landmark: true, role: 'navigation' }),
      candidate(2, 'div0'),
    ]);
    expect(atoms.map((atom) => [atom.members[0]?.node, atom.landmark])).toEqual([
      [2, false],
      [1, true],
    ]);
  });

  it('counts run tails the extractor omitted', () => {
    const atoms = buildExactAtoms([candidate(1, 'li00', { omittedRepeats: 50 })]);
    expect(atoms[0]?.instanceCount).toBe(51);
  });

  it('sorts by instance count, then key, and derives ids from the key', () => {
    const atoms = buildExactAtoms([
      candidate(1, 'cccc'),
      candidate(2, 'cccc'),
      candidate(3, 'bbbb'),
      candidate(4, 'bbbb'),
      candidate(5, 'bbbb'),
      candidate(6, 'aaaa'),
      candidate(7, 'aaaa'),
    ]);
    expect(atoms.map((atom) => atom.shapeHash)).toEqual(['bbbb', 'aaaa', 'cccc']);
    const again = buildExactAtoms([candidate(10, 'aaaa'), candidate(11, 'aaaa')]);
    expect(again[0]?.id).toBe(atoms[1]?.id);
  });
});
