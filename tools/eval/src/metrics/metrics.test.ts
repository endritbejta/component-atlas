import { describe, expect, it } from 'vitest';
import { adjustedRandIndex } from './ari';
import { bcubed } from './bcubed';
import { alignClusterings, concatAlignments, type Cluster } from './clustering';
import { isNoise, mergeErrors, splitErrors } from './errors';
import { matchClusters } from './matching';
import { highConfidenceStats, poolHighConfidence } from './confidence';
import { acceptedNameRate, nameKey } from './names';

const c = (id: string, ...members: number[]): Cluster => ({ id, members });

/** Two true components: cards 1–4 and buttons 5–6. */
const truth = [c('card', 1, 2, 3, 4), c('button', 5, 6)];

const scores = (t: readonly Cluster[], p: readonly Cluster[]) => {
  const aligned = alignClusterings(t, p);
  return { ...bcubed(aligned), ari: adjustedRandIndex(aligned) };
};

describe('B-cubed and ARI', () => {
  it('score a perfect prediction 1 everywhere', () => {
    expect(scores(truth, [c('a', 1, 2, 3, 4), c('b', 5, 6)])).toEqual({
      precision: 1,
      recall: 1,
      f1: 1,
      items: 6,
      ari: 1,
    });
  });

  it('punish merging everything into one cluster in precision only', () => {
    // Cards: 4/6 of their cluster is right; buttons 2/6. P = (4·4/6 + 2·2/6) / 6 = 20/36.
    const s = scores(truth, [c('all', 1, 2, 3, 4, 5, 6)]);
    expect(s.precision).toBeCloseTo(20 / 36, 12);
    expect(s.recall).toBe(1);
    expect(s.f1).toBeCloseTo((2 * (20 / 36)) / (20 / 36 + 1), 12);
    // Pairs: 15 in all, 7 true pairs, all 15 predicted, 7 agree; expected 7·15/15 = 7, max 11 → 0.
    expect(s.ari).toBeCloseTo(0, 12);
  });

  it('punish splitting everything into singletons in recall only', () => {
    // Predicting nothing makes every item a singleton. Cards recall 1/4, buttons 1/2: R = (4·¼ + 2·½) / 6.
    const s = scores(truth, []);
    expect(s.precision).toBe(1);
    expect(s.recall).toBeCloseTo(2 / 6, 12);
    expect(s.f1).toBeCloseTo(0.5, 12);
    expect(s.ari).toBe(0);
  });

  it('matches a hand-computed mixed case', () => {
    // Truth {1,2,3} {4,5}; predicted {1,2} {3,4,5}.
    // P: 1,2 → 2/2; 3 → 1/3; 4,5 → 2/3 each. (1+1+⅓+⅔+⅔)/5 = 11/15.
    // R: 1,2 → 2/3; 3 → 1/3; 4,5 → 2/2.     (⅔+⅔+⅓+1+1)/5 = 11/15.
    const s = scores([c('t1', 1, 2, 3), c('t2', 4, 5)], [c('p1', 1, 2), c('p2', 3, 4, 5)]);
    expect(s.precision).toBeCloseTo(11 / 15, 12);
    expect(s.recall).toBeCloseTo(11 / 15, 12);
    expect(s.f1).toBeCloseTo(11 / 15, 12);
    // Cells 2,1,2 → 2 agreeing pairs; truth pairs 3+1, predicted 1+3; expected 16/10; max 4.
    expect(s.ari).toBeCloseTo((2 - 1.6) / (4 - 1.6), 12);
  });

  it('treat predicted noise as a precision error and missed nodes as a recall error', () => {
    // Nodes 7–9 are an atom nobody labelled: each sits with two strangers.
    const noisy = scores(truth, [c('a', 1, 2, 3, 4), c('b', 5, 6), c('noise', 7, 8, 9)]);
    expect(noisy.items).toBe(9);
    expect(noisy.precision).toBeCloseTo((6 + 3 * (1 / 3)) / 9, 12);
    expect(noisy.recall).toBe(1);

    // Card 4 was never predicted: it is a singleton on the predicted side.
    const missed = scores(truth, [c('a', 1, 2, 3), c('b', 5, 6)]);
    expect(missed.precision).toBe(1);
    expect(missed.recall).toBeCloseTo((3 * (3 / 4) + 1 / 4 + 2) / 6, 12);
  });

  it('score nothing to compare as perfect rather than NaN', () => {
    expect(scores([], [])).toEqual({ precision: 1, recall: 1, f1: 1, items: 0, ari: 1 });
  });

  it('give ARI 1 to identical trivial clusterings', () => {
    expect(scores([c('a', 1), c('b', 2)], []).ari).toBe(1);
    expect(scores([c('a', 1, 2, 3)], [c('x', 1, 2, 3)]).ari).toBe(1);
  });

  it('pools pages for micro averages without letting clusters span pages', () => {
    const page = alignClusterings([c('t', 1, 2)], [c('p', 1, 2)]);
    const pooled = concatAlignments([page, page]);
    expect(pooled.items).toHaveLength(4);
    expect(bcubed(pooled).precision).toBe(1);
    expect(adjustedRandIndex(pooled)).toBe(1);
  });

  it('refuses a clustering that lists an item twice', () => {
    expect(() => alignClusterings([c('a', 1), c('b', 1)], [])).toThrow('truth: item 1 is in two clusters');
  });
});

describe('cluster matching', () => {
  it('pairs clusters one to one by Jaccard, best first, at the threshold or above', () => {
    const matching = matchClusters(
      truth,
      [c('cards-a', 1, 2, 3), c('cards-b', 4), c('buttons', 5, 6, 7, 8)],
      0.5,
    );
    expect(matching.matches).toEqual([
      { truth: 'card', predicted: 'cards-a', overlap: 3, jaccard: 0.75 },
      { truth: 'button', predicted: 'buttons', overlap: 2, jaccard: 0.5 },
    ]);
    expect(matching.unmatchedTruth).toEqual([]);
    expect(matching.unmatchedPredicted).toEqual(['cards-b']);
  });

  it('leaves a component split into halves below the threshold unmatched', () => {
    const matching = matchClusters([c('card', 1, 2, 3, 4, 5)], [c('x', 1, 2), c('y', 3, 4)], 0.5);
    expect(matching.matches).toEqual([]);
    expect(matching.unmatchedTruth).toEqual(['card']);
  });

  it('does not depend on input order', () => {
    const predicted = [c('p', 1, 2), c('q', 3, 4), c('r', 5, 6)];
    expect(matchClusters(truth, predicted, 0.5)).toEqual(
      matchClusters([...truth].reverse(), [...predicted].reverse(), 0.5),
    );
  });
});

describe('split and merge errors', () => {
  it('lists a true component spread over atoms and partly not predicted, worst first', () => {
    const errors = splitErrors(truth, [c('x', 1, 2), c('y', 3), c('b', 5, 6)]);
    expect(errors).toEqual([
      {
        cluster: 'card',
        size: 4,
        misplaced: 2,
        fragments: [
          { cluster: 'x', count: 2 },
          { cluster: 'y', count: 1 },
          { cluster: null, count: 1 },
        ],
      },
    ]);
  });

  it('counts not-predicted instances as singletons: only one of them is whole', () => {
    const [error] = splitErrors([c('card', 1, 2, 3)], []);
    expect(error?.misplaced).toBe(2);
  });

  it('lists a predicted cluster that mixes components and unlabelled nodes', () => {
    const errors = mergeErrors(truth, [c('mix', 1, 2, 3, 5, 9), c('b', 6)]);
    expect(errors).toEqual([
      {
        cluster: 'mix',
        size: 5,
        misplaced: 2,
        fragments: [
          { cluster: 'card', count: 3 },
          { cluster: 'button', count: 1 },
          { cluster: null, count: 1 },
        ],
      },
    ]);
  });

  it('tells noise (nothing labelled) apart from merges of components', () => {
    const errors = mergeErrors(truth, [c('mix', 1, 2, 3, 5), c('decor', 7, 8, 9)]);
    const merge = errors.find((e) => e.cluster === 'mix');
    const noise = errors.find((e) => e.cluster === 'decor');
    expect(merge && isNoise(merge)).toBe(false);
    expect(noise).toMatchObject({ cluster: 'decor', misplaced: 2, fragments: [{ cluster: null, count: 3 }] });
    expect(noise && isNoise(noise)).toBe(true);
  });

  it('lists nothing for a perfect prediction', () => {
    const perfect = [c('a', 1, 2, 3, 4), c('b', 5, 6)];
    expect(splitErrors(truth, perfect)).toEqual([]);
    expect(mergeErrors(truth, perfect)).toEqual([]);
  });
});

describe('accepted-name rate', () => {
  const accepted = new Map([['card', { name: 'ProductCard', synonyms: ['Product tile'] }]]);
  const matches = [{ truth: 'card', predicted: 'p', overlap: 4, jaccard: 1 }];

  it('is n/a while the predictor names nothing', () => {
    expect(acceptedNameRate(matches, accepted, new Map())).toBeNull();
  });

  it('accepts the name or a synonym, ignoring case and separators', () => {
    expect(acceptedNameRate(matches, accepted, new Map([['p', 'product-card']]))).toBe(1);
    expect(acceptedNameRate(matches, accepted, new Map([['p', 'ProductTile']]))).toBe(1);
    expect(acceptedNameRate(matches, accepted, new Map([['p', 'Card']]))).toBe(0);
    expect(nameKey('Button (footer)')).toBe('buttonfooter');
  });
});

describe('High-confidence stats', () => {
  const accepted = new Map([
    ['card', { name: 'ProductCard', synonyms: [] }],
    ['link', { name: 'FooterLink', synonyms: [] }],
  ]);
  const matches = [
    { truth: 'card', predicted: 'p1', overlap: 4, jaccard: 1 },
    { truth: 'link', predicted: 'p2', overlap: 4, jaccard: 1 },
  ];

  it('counts High predictions, those that match, and those named acceptably', () => {
    const predicted = [
      { id: 'p1', name: 'ProductCard', confidence: 'high' as const },
      { id: 'p2', name: 'Link', confidence: 'high' as const },
      { id: 'p3', name: 'Block', confidence: 'high' as const },
      { id: 'p4', name: 'FooterLink', confidence: 'medium' as const },
    ];
    expect(highConfidenceStats(predicted, matches, accepted)).toEqual({
      predicted: 3,
      matched: 2,
      accepted: 1,
    });
  });

  it('is null for a predictor that scores no confidence, and pools only measured pages', () => {
    expect(highConfidenceStats([{ id: 'p1', name: 'ProductCard' }], matches, accepted)).toBeNull();
    expect(
      poolHighConfidence([
        { predicted: 3, matched: 2, accepted: 1 },
        null,
        { predicted: 1, matched: 1, accepted: 1 },
      ]),
    ).toEqual({ predicted: 4, matched: 3, accepted: 2 });
    expect(poolHighConfidence([null])).toBeNull();
  });
});
