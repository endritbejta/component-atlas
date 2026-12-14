import { describe, expect, it } from 'vitest';
import { buildExactAtoms } from '../atoms/exact-atoms';
import { DEFAULT_SETTINGS } from '../config';
import { NO_ARRANGEMENT } from '../fingerprint/arrangement';
import type { Candidate } from '../fingerprint/fingerprint';
import { clusterAtoms, joinSiblingLooks } from './cluster-atoms';

describe('joinSiblingLooks', () => {
  it('joins the groups a sibling pair links, transitively, keeping groups in first-atom order', () => {
    expect(
      joinSiblingLooks(
        [[0, 3], [1], [2], [4]],
        [
          [3, 1],
          [1, 4],
        ],
      ),
    ).toEqual([[0, 1, 3, 4], [2]]);
  });

  it('leaves the groups as they are without a pair, or with a pair inside one group', () => {
    expect(joinSiblingLooks([[0, 1], [2]], [])).toEqual([[0, 1], [2]]);
    expect(joinSiblingLooks([[0, 1], [2]], [[0, 1]])).toEqual([[0, 1], [2]]);
  });
});

describe('clusterAtoms with sibling looks', () => {
  const SIGNATURE = 'bg:fff fg:333 bd:box r:5-12 sh:1 fs:m fw:4 op:1';
  const entry = (
    node: number,
    parent: number,
    shapeHash: string,
    shingles: string[],
    tokens = ['function', 'py'],
  ) =>
    ({
      node,
      outer: node,
      tag: 'dl',
      role: null,
      landmark: false,
      atomic: null,
      context: 'section',
      parent,
      shapeHash,
      styleSignature: SIGNATURE,
      shingles,
      descriptor: 'dl',
      classes: { tokens, modifiers: [], scopes: [] },
      omittedRepeats: 0,
      arrangement: NO_ARRANGEMENT,
    }) satisfies Candidate;
  // Three looks of one API entry; each meets the next in one section only, never all three together.
  const plain = ['dl', 'dl>dd', 'dl>dt'];
  const sample = ['dl', 'dl>dd', 'dl>dt', 'dd>div', 'div>pre', 'pre>span'];
  const note = ['dl', 'dl>dt', 'dt>em', 'dt>abbr', 'dl>p', 'p>a', 'a>code'];
  const looks = [
    entry(1, 100, 'a1a1', plain),
    entry(2, 100, 'b2b2', sample),
    entry(3, 200, 'b2b2', sample),
    entry(4, 200, 'c3c3', note),
    entry(5, 300, 'c3c3', note),
  ];

  it('lists looks linked through shared containers as one component', () => {
    const clusters = clusterAtoms(buildExactAtoms(looks), DEFAULT_SETTINGS);
    expect(clusters).toHaveLength(1);
    expect(clusters[0]?.instanceCount).toBe(5);
  });

  it('keeps them apart when declared variants do not merge: below the threshold, or switched off', () => {
    for (const settings of [
      { ...DEFAULT_SETTINGS, mergeThreshold: 1 },
      { ...DEFAULT_SETTINGS, declaredVariantSimilarity: 0 },
    ])
      expect(clusterAtoms(buildExactAtoms(looks), settings).length).toBeGreaterThan(1);
  });

  it('keeps them apart when their class names differ', () => {
    const renamed = looks.map((candidate) =>
      candidate.shapeHash === 'c3c3'
        ? { ...candidate, classes: { ...candidate.classes, tokens: ['class', 'py'] } }
        : candidate,
    );
    expect(clusterAtoms(buildExactAtoms(renamed), DEFAULT_SETTINGS)).toHaveLength(2);
  });
});
