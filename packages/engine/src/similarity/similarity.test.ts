import { describe, expect, it } from 'vitest';
import { buildExactAtoms, type ExactAtom } from '../atoms/exact-atoms';
import { DEFAULT_SETTINGS } from '../config';
import { NO_ARRANGEMENT, type Arrangement } from '../fingerprint/arrangement';
import type { Candidate } from '../fingerprint/fingerprint';
import {
  MAX_DISTINCT_SIMILARITY,
  atomSimilarity,
  declaredVariantPairs,
  profileAtom,
  sharedValues,
} from './atom-similarity';
import { isSortedSubset, sortedJaccard } from './jaccard';
import { parseStyleSignature, styleSimilarity } from './style-similarity';

const SIGNATURE = 'bg:fff fg:333 bd:box r:5-12 sh:1 fs:m fw:4 op:1';

describe('sortedJaccard', () => {
  it.each([
    [[], [], 1],
    [['a'], [], 0],
    [['a', 'b'], ['a', 'b'], 1],
    [['a', 'b', 'c'], ['b', 'c', 'd'], 0.5],
    [['a'], ['b'], 0],
  ])('%j ~ %j = %d', (a, b, expected) => {
    expect(sortedJaccard(a, b)).toBe(expected);
  });

  it('shrinks small sets with a prior: one shared path of one is weaker than ten of ten', () => {
    expect(sortedJaccard(['a'], ['a'], 1)).toBe(0.5);
    const ten = Array.from({ length: 10 }, (_, i) => `p${i}`);
    expect(sortedJaccard(ten, ten, 1)).toBeCloseTo(10 / 11);
  });
});

describe('styleSimilarity', () => {
  const sim = (a: string, b: string) => styleSimilarity(parseStyleSignature(a), parseStyleSignature(b));

  it('is 1 for equal signatures', () => {
    expect(sim(SIGNATURE, SIGNATURE)).toBe(1);
  });

  it('is unknown (null) when either side was not styled, so the caller leaves style out', () => {
    expect(sim('unstyled', SIGNATURE)).toBeNull();
    expect(sim('unstyled', 'unstyled')).toBeNull();
  });

  it('scores near colours as near and distant ones as different', () => {
    const near = sim(SIGNATURE, SIGNATURE.replace('bg:fff', 'bg:eee'));
    const far = sim(SIGNATURE, SIGNATURE.replace('bg:fff', 'bg:00f'));
    expect(near).toBeGreaterThan(far ?? 1);
    expect(near).toBeLessThan(1);
    // Only the background differs, at weight 0.15 of 0.7.
    expect(far).toBeCloseTo(1 - 0.15 / 0.7);
  });

  it('counts a translucent background as partly different from an opaque one', () => {
    expect(sim(SIGNATURE, SIGNATURE.replace('bg:fff', 'bg:fff/5'))).toBeCloseTo(1 - (0.15 * 0.5) / 0.7);
  });

  it('treats neighbouring radius and font-size buckets as half alike', () => {
    expect(sim(SIGNATURE, SIGNATURE.replace('r:5-12', 'r:13+'))).toBeCloseTo(1 - (0.075 * 0.5) / 0.7);
    expect(sim(SIGNATURE, SIGNATURE.replace('fs:m', 'fs:xl'))).toBeCloseTo(1 - 0.1 / 0.7);
  });

  it('compares background images and unparsed colours by equality', () => {
    expect(
      sim(SIGNATURE.replace('bg:fff', 'bg:url'), SIGNATURE.replace('bg:fff', 'bg:gradient')),
    ).toBeCloseTo(1 - 0.15 / 0.7);
  });
});

const candidate = (node: number, overrides: Partial<Candidate> = {}): Candidate => ({
  node,
  outer: node,
  tag: 'article',
  role: 'article',
  landmark: false,
  atomic: null,
  context: 'li',
  // A container of its own: no two candidates are siblings unless a test says so.
  parent: 10_000 + node,
  shapeHash: 'aaaa',
  styleSignature: SIGNATURE,
  shingles: ['article', 'article>h3', 'article>img', 'article>p'],
  descriptor: 'article(img, h3, p)',
  classes: { tokens: ['card'], modifiers: [], scopes: [] },
  omittedRepeats: 0,
  arrangement: NO_ARRANGEMENT,
  ...overrides,
});

const atomOf = (...members: Candidate[]): ExactAtom => {
  const [atom] = buildExactAtoms(members);
  if (!atom) throw new Error('no atom');
  return atom;
};

describe('profileAtom', () => {
  it('represents an atom by its most common shingle set and the class tokens all members share', () => {
    const profile = profileAtom(
      atomOf(
        candidate(1, { classes: { tokens: ['card', 'featured'], modifiers: [], scopes: [] } }),
        candidate(2, { shingles: ['article', 'article>h3'] }),
        candidate(3),
      ),
    );
    expect(profile.shingles).toEqual(['article', 'article>h3', 'article>img', 'article>p']);
    expect(profile.paths).toEqual(['article>h3', 'article>img', 'article>p']);
    expect(profile.classTokens).toEqual(['card']);
  });

  it('lists shared values in the first list’s order', () => {
    expect(
      sharedValues([
        ['a', 'b', 'c'],
        ['c', 'a'],
        ['a', 'c', 'd'],
      ]),
    ).toEqual(['a', 'c']);
    expect(sharedValues([])).toEqual([]);
  });
});

describe('atomSimilarity', () => {
  const card = profileAtom(atomOf(candidate(1)));
  const withBadge = profileAtom(
    atomOf(
      candidate(2, {
        shapeHash: 'bbbb',
        shingles: ['article', 'article>h3', 'article>img', 'article>p', 'article>span'],
      }),
    ),
  );

  it('is 1 for an atom with itself, and below 1 for distinct atoms even when every signal agrees', () => {
    expect(atomSimilarity(card, card, DEFAULT_SETTINGS)).toBe(1);
    // Leaves have no paths, so equal style and classes would score a full 1 without the cap.
    const leaf = (node: number, shapeHash: string) =>
      profileAtom(atomOf(candidate(node, { tag: 'a', role: 'link', shapeHash, shingles: ['a'] })));
    expect(atomSimilarity(leaf(3, 'cccc'), leaf(4, 'dddd'), DEFAULT_SETTINGS)).toBe(MAX_DISTINCT_SIMILARITY);
  });

  it('scores declared variants at least the floor: one shape, a shared class token, only colours apart', () => {
    const recolour = (node: number, signature: string) =>
      profileAtom(
        atomOf(
          candidate(node, {
            tag: 'a',
            role: 'link',
            shapeHash: 'eeee',
            shingles: ['a'],
            styleSignature: signature,
          }),
        ),
      );
    const blue = recolour(5, SIGNATURE.replace('bg:fff', 'bg:07f'));
    const red = recolour(6, SIGNATURE.replace('bg:fff', 'bg:d34'));
    const round = recolour(7, SIGNATURE.replace('bg:fff', 'bg:d34').replace(/r:\S+/, 'r:pill'));
    expect(atomSimilarity(blue, red, { ...DEFAULT_SETTINGS, declaredVariantSimilarity: 0 })).toBeLessThan(
      DEFAULT_SETTINGS.declaredVariantSimilarity,
    );
    expect(atomSimilarity(blue, red, DEFAULT_SETTINGS)).toBe(DEFAULT_SETTINGS.declaredVariantSimilarity);
    // A different radius is a different look, not a recolour: similarity proper decides.
    expect(atomSimilarity(blue, round, DEFAULT_SETTINGS)).toBeLessThan(
      DEFAULT_SETTINGS.declaredVariantSimilarity,
    );
    expect(declaredVariantPairs([blue, red, round, card])).toEqual([
      [0, 1],
      [0, 2],
      [1, 2],
    ]);
  });

  it('scores a card with an optional badge close to the card without one', () => {
    // paths: 3 of 4 shared, with the prior 3/5; style 1; classes 1.
    const expected = (0.45 * (3 / 5) + 0.3 + 0.15) / 0.9;
    const proper = { ...DEFAULT_SETTINGS, declaredVariantSimilarity: 0 };
    expect(atomSimilarity(card, withBadge, proper)).toBeCloseTo(expected);
    // Every path of the card is in the badged one, and they share a class: one component, an optional part.
    expect(atomSimilarity(card, withBadge, DEFAULT_SETTINGS)).toBe(
      DEFAULT_SETTINGS.declaredVariantSimilarity,
    );
    expect(declaredVariantPairs([card, withBadge])).toEqual([[0, 1]]);
  });

  it('never matches roots of a different tag or role', () => {
    const section = profileAtom(atomOf(candidate(4, { tag: 'section', role: null, shapeHash: 'dddd' })));
    expect(atomSimilarity(card, section, DEFAULT_SETTINGS)).toBe(0);
  });

  it('leaves out a signal one side lacks and re-normalises the rest', () => {
    const bare = profileAtom(
      atomOf(
        candidate(5, {
          shapeHash: 'eeee',
          styleSignature: 'unstyled',
          classes: { tokens: [], modifiers: [], scopes: [] },
        }),
      ),
    );
    // Only structure is left: the paths are equal, 3 of 3 with the prior 3/4.
    expect(atomSimilarity(card, bare, DEFAULT_SETTINGS)).toBeCloseTo(3 / 4);
  });

  it('tells card layouts built from the same parts apart by their arrangement', () => {
    const laidOut = (node: number, shapeHash: string, arrangement: Arrangement) =>
      profileAtom(atomOf(candidate(node, { shapeHash, arrangement })));
    const stacked = laidOut(8, '2222', { flow: 'column', media: 'top' });
    const sideBySide = laidOut(9, '3333', { flow: 'row', media: 'start' });
    const alsoStacked = laidOut(10, '4444', { flow: 'column', media: 'top' });
    const apart = atomSimilarity(stacked, sideBySide, DEFAULT_SETTINGS);
    expect(apart).toBeLessThan(atomSimilarity(stacked, alsoStacked, DEFAULT_SETTINGS));
    // Weight 0 leaves the signal out: the two layouts score as the same card again.
    const ignored = { ...DEFAULT_SETTINGS, arrangementWeight: 0 };
    expect(atomSimilarity(stacked, sideBySide, ignored)).toBeCloseTo(
      atomSimilarity(stacked, alsoStacked, ignored),
    );
  });

  it('judges childless atoms on style and classes alone', () => {
    const leaf = (node: number, shapeHash: string, styleSignature: string) =>
      profileAtom(
        atomOf(
          candidate(node, {
            tag: 'a',
            role: 'link',
            shapeHash,
            styleSignature,
            shingles: ['a'],
            classes: { tokens: [], modifiers: [], scopes: [] },
          }),
        ),
      );
    const grey = leaf(6, 'ffff', SIGNATURE.replace('fg:333', 'fg:999'));
    const blue = leaf(7, '1111', SIGNATURE.replace('fg:333', 'fg:00f'));
    expect(atomSimilarity(grey, blue, DEFAULT_SETTINGS)).toBeCloseTo(
      styleSimilarity(grey.style, blue.style) ?? -1,
    );
  });
});

describe('isSortedSubset', () => {
  it.each<readonly [readonly string[], readonly string[], boolean]>([
    [[], ['a'], true],
    [['a', 'c'], ['a', 'b', 'c'], true],
    [['a', 'd'], ['a', 'b', 'c'], false],
    [['a', 'b', 'c'], ['a', 'c'], false],
  ])('%j ⊆ %j is %s', (part, whole, expected) => {
    expect(isSortedSubset(part, whole)).toBe(expected);
  });
});

describe('optional parts', () => {
  it('needs OPTIONAL_PARTS_MIN_PATHS paths on the smaller side: a bare link is not a part of every card', () => {
    const small = profileAtom(
      atomOf(candidate(8, { shapeHash: 'ffff', shingles: ['article', 'article>h3'] })),
    );
    const large = profileAtom(atomOf(candidate(9)));
    expect(atomSimilarity(small, large, DEFAULT_SETTINGS)).toBeLessThan(
      DEFAULT_SETTINGS.declaredVariantSimilarity,
    );
    expect(declaredVariantPairs([small, large])).toEqual([]);
  });
});

describe('same structure, another shape', () => {
  const item = (node: number, overrides: Partial<Candidate> = {}) =>
    profileAtom(
      atomOf(
        candidate(node, {
          tag: 'li',
          role: 'listitem',
          shingles: ['li', 'li>a', 'a>span'],
          classes: { tokens: ['faceted-item'], modifiers: [], scopes: [] },
          ...overrides,
        }),
      ),
    );
  // Two paths only: below OPTIONAL_PARTS_MIN_PATHS, so only the same-structure rule can pair them.
  const oneLine = item(10, { shapeHash: 'a1a1' });
  const wrapped = item(11, { shapeHash: 'b2b2', styleSignature: SIGNATURE.replace('bg:fff', 'bg:eee') });
  const proper = { ...DEFAULT_SETTINGS, declaredVariantSimilarity: 0 };

  it('pairs atoms with the same elements below the root, a shared class and only the skin apart', () => {
    expect(atomSimilarity(oneLine, wrapped, proper)).toBeLessThan(DEFAULT_SETTINGS.declaredVariantSimilarity);
    expect(atomSimilarity(oneLine, wrapped, DEFAULT_SETTINGS)).toBe(
      DEFAULT_SETTINGS.declaredVariantSimilarity,
    );
    expect(declaredVariantPairs([oneLine, wrapped])).toEqual([[0, 1]]);
  });

  it('leaves them apart without a shared class token', () => {
    const unnamed = item(12, {
      shapeHash: 'c3c3',
      classes: { tokens: ['other'], modifiers: [], scopes: [] },
    });
    expect(atomSimilarity(oneLine, unnamed, DEFAULT_SETTINGS)).toBeLessThan(
      DEFAULT_SETTINGS.declaredVariantSimilarity,
    );
    expect(declaredVariantPairs([oneLine, unnamed])).toEqual([]);
  });

  it('leaves them apart when the elements below the root differ', () => {
    const other = item(13, { shapeHash: 'd4d4', shingles: ['li', 'li>a', 'a>img'] });
    expect(atomSimilarity(oneLine, other, DEFAULT_SETTINGS)).toBeLessThan(
      DEFAULT_SETTINGS.declaredVariantSimilarity,
    );
  });

  it('leaves them apart when more than the skin differs', () => {
    const rounded = item(14, { shapeHash: 'e5e5', styleSignature: SIGNATURE.replace(/r:\S+/, 'r:pill') });
    expect(atomSimilarity(oneLine, rounded, DEFAULT_SETTINGS)).toBeLessThan(
      DEFAULT_SETTINGS.declaredVariantSimilarity,
    );
  });

  it('never pairs leaves by it: two childless links share no structure', () => {
    const link = (node: number, shapeHash: string, signature: string) =>
      item(node, { tag: 'a', role: 'link', shapeHash, shingles: ['a'], styleSignature: signature });
    const blue = link(15, 'f6f6', SIGNATURE.replace('bg:fff', 'bg:07f').replace('fs:m', 'fs:l'));
    const grey = link(16, 'a7a7', SIGNATURE.replace('bg:fff', 'bg:eee'));
    expect(atomSimilarity(blue, grey, DEFAULT_SETTINGS)).toBeLessThan(
      DEFAULT_SETTINGS.declaredVariantSimilarity,
    );
    expect(declaredVariantPairs([blue, grey])).toEqual([]);
  });
});

describe('sibling looks', () => {
  // Two looks of one API entry: different structure and a different skin, so no other rule pairs them.
  const entry = (node: number, overrides: Partial<Candidate> = {}) =>
    profileAtom(
      atomOf(
        candidate(node, {
          tag: 'dl',
          role: null,
          classes: { tokens: ['function', 'py'], modifiers: [], scopes: [] },
          ...overrides,
        }),
      ),
    );
  const plain = entry(20, { parent: 1, shapeHash: 'a1a1', shingles: ['dl', 'dl>dd', 'dl>dt'] });
  const withSample = (overrides: Partial<Candidate>) =>
    entry(21, {
      shapeHash: 'b2b2',
      shingles: ['dl', 'dl>dd', 'dl>dt', 'dd>div', 'div>pre'],
      styleSignature: SIGNATURE.replace(/r:\S+/, 'r:pill'),
      ...overrides,
    });

  it('pairs atoms with one root and the same class names listed in one container', () => {
    const sibling = withSample({ parent: 1 });
    expect(
      atomSimilarity(plain, sibling, { ...DEFAULT_SETTINGS, declaredVariantSimilarity: 0 }),
    ).toBeLessThan(DEFAULT_SETTINGS.declaredVariantSimilarity);
    expect(atomSimilarity(plain, sibling, DEFAULT_SETTINGS)).toBe(DEFAULT_SETTINGS.declaredVariantSimilarity);
    expect(declaredVariantPairs([plain, sibling])).toEqual([[0, 1]]);
  });

  it('leaves them apart in different containers: one class can name different components', () => {
    const elsewhere = withSample({ parent: 2 });
    expect(atomSimilarity(plain, elsewhere, DEFAULT_SETTINGS)).toBeLessThan(
      DEFAULT_SETTINGS.declaredVariantSimilarity,
    );
    expect(declaredVariantPairs([plain, elsewhere])).toEqual([]);
  });

  it('needs exactly the same class names: one shared token is not enough', () => {
    const modified = withSample({
      parent: 1,
      classes: { tokens: ['class', 'py'], modifiers: [], scopes: [] },
    });
    expect(atomSimilarity(plain, modified, DEFAULT_SETTINGS)).toBeLessThan(
      DEFAULT_SETTINGS.declaredVariantSimilarity,
    );
  });

  it('needs class names at all: unnamed siblings are only as alike as they measure', () => {
    const none = { tokens: [], modifiers: [], scopes: [] };
    const bare = entry(22, {
      parent: 1,
      shapeHash: 'c3c3',
      shingles: ['dl', 'dl>dd', 'dl>dt'],
      classes: none,
    });
    const bareSibling = withSample({ parent: 1, classes: none });
    expect(atomSimilarity(bare, bareSibling, DEFAULT_SETTINGS)).toBeLessThan(
      DEFAULT_SETTINGS.declaredVariantSimilarity,
    );
    expect(declaredVariantPairs([bare, bareSibling])).toEqual([]);
  });

  it('needs the same root: a link and a button side by side stay apart', () => {
    const button = withSample({ parent: 1, tag: 'button', role: 'button' });
    expect(atomSimilarity(plain, button, DEFAULT_SETTINGS)).toBe(0);
  });

  it('never counts the root as a shared container', () => {
    expect(profileAtom(atomOf(candidate(26, { parent: -1 }))).parents).toEqual([]);
  });

  it('records the containers an atom is listed in, sorted and once each', () => {
    const spread = profileAtom(
      atomOf(candidate(23, { parent: 7 }), candidate(24, { parent: 3 }), candidate(25, { parent: 7 })),
    );
    expect(spread.parents).toEqual([3, 7]);
  });
});

describe('one control written as a link and as a button', () => {
  const control = (node: number, overrides: Partial<Candidate> = {}) =>
    profileAtom(
      atomOf(
        candidate(node, {
          tag: 'a',
          role: 'link',
          atomic: 'control',
          shapeHash: `s${node}`,
          shingles: ['a'],
          classes: { tokens: ['primary-btn'], modifiers: [], scopes: [] },
          ...overrides,
        }),
      ),
    );
  const link = control(30);
  const button = (overrides: Partial<Candidate> = {}) =>
    control(31, { tag: 'button', role: 'button', ...overrides });

  it('pairs a link and a button drawn as controls with the same class names, only the skin apart', () => {
    const recoloured = button({ styleSignature: SIGNATURE.replace('bg:fff', 'bg:07e') });
    expect(atomSimilarity(link, recoloured, DEFAULT_SETTINGS)).toBe(
      DEFAULT_SETTINGS.declaredVariantSimilarity,
    );
    expect(declaredVariantPairs([link, recoloured])).toEqual([[0, 1]]);
  });

  it('leaves them apart with other class names: one class shared is not the author saying one component', () => {
    const other = button({ classes: { tokens: ['primary-btn', 'menu-toggle'], modifiers: [], scopes: [] } });
    expect(atomSimilarity(link, other, DEFAULT_SETTINGS)).toBe(0);
  });

  it('leaves them apart when more than the skin differs, or when one is not drawn as a control', () => {
    expect(
      atomSimilarity(
        link,
        button({ styleSignature: SIGNATURE.replace('r:5-12', 'r:pill') }),
        DEFAULT_SETTINGS,
      ),
    ).toBe(0);
    expect(atomSimilarity(control(32, { atomic: null }), button(), DEFAULT_SETTINGS)).toBe(0);
  });

  it('needs class names at all', () => {
    const none = { tokens: [], modifiers: [], scopes: [] };
    expect(atomSimilarity(control(33, { classes: none }), button({ classes: none }), DEFAULT_SETTINGS)).toBe(
      0,
    );
  });
});
