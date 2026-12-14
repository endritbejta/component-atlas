import type { NameVerdict } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import {
  CORRECTION_RULES,
  correctionCount,
  estimateCorrections,
  splitUnits,
  type CorrectionInput,
  type CorrectionRuleSet,
} from './corrections';
import { median } from './corpus';
import type { Cluster } from './metrics/clustering';
import type { PredictedCluster } from './prediction';
import type { TruthCluster } from './truth';

const truth = (id: string, name: string, members: number[], synonyms: string[] = []): TruthCluster => ({
  id,
  name,
  synonyms,
  category: 'card',
  members,
});

const atom = (id: string, ...members: number[]): Cluster => ({ id, members });

/** A predicted component of `atoms` (the medoid first); every atom its own variant unless `variants` says so. */
const component = (
  name: string,
  atoms: Cluster[],
  variants: string[][] = atoms.map((a) => [a.id]),
): PredictedCluster => {
  const [medoid] = atoms;
  if (!medoid) throw new Error('a component needs an atom');
  return {
    id: medoid.id,
    name,
    label: name,
    members: atoms.flatMap((a) => a.members).sort((x, y) => x - y),
    structure: { atoms, variants },
  };
};

const estimate = (input: Partial<CorrectionInput>) =>
  estimateCorrections({ truth: [], predicted: [], verdicts: [], ...input });

const kinds = (input: Partial<CorrectionInput>) =>
  estimate(input).corrections.map((c) => `${c.kind}:${c.reason}`);

const cards = truth('card', 'ProductCard', [1, 2, 3, 4]);
const buttons = truth('button', 'Button', [5, 6], ['Btn']);

describe('estimateCorrections', () => {
  it('scores a page the engine got right, names included, 0', () => {
    const result = estimate({
      truth: [cards, buttons],
      predicted: [component('ProductCard', [atom('a', 1, 2, 3, 4)]), component('Btn', [atom('b', 5, 6)])],
    });
    expect(correctionCount(result)).toBe(0);
    expect(result.byKind).toEqual({ rename: 0, hide: 0, merge: 0, split: 0 });
    expect(result.missed).toEqual([]);
    expect(result.strayInstances).toBe(0);
  });

  it('hides a component no label covers', () => {
    expect(
      kinds({
        truth: [cards],
        predicted: [
          component('ProductCard', [atom('a', 1, 2, 3, 4)]),
          component('Block', [atom('x', 9, 10)]),
        ],
      }),
    ).toEqual(['hide:not-a-component']);
  });

  it('renames a labelled component whose name neither the label nor a synonym accepts', () => {
    expect(kinds({ truth: [cards], predicted: [component('Card', [atom('a', 1, 2, 3, 4)])] })).toEqual([
      'rename:wrong-name',
    ]);
  });

  it('merges one labelled component listed as two, keeping the piece whose name is accepted', () => {
    const result = estimate({
      truth: [cards],
      predicted: [component('Card', [atom('a', 1, 2)]), component('ProductCard', [atom('b', 3, 4)])],
    });
    expect(result.corrections).toEqual([
      { kind: 'merge', reason: 'split-component', component: 'b', truth: 'card' },
    ]);
  });

  it('splits off the atoms of another labelled component and merges them where they belong', () => {
    // The card component swallowed one button atom; the other buttons are a component of their own.
    const result = estimate({
      truth: [cards, truth('button', 'Button', [5, 6, 7])],
      predicted: [
        component('ProductCard', [atom('a', 1, 2, 3, 4), atom('a2', 5)]),
        component('Button', [atom('b', 6, 7)]),
      ],
    });
    expect(result.corrections.map((c) => `${c.kind}:${c.reason}:${c.component}`)).toEqual([
      'split:mixed-components:a',
      'merge:split-component:b',
    ]);
  });

  it('splits off unlabelled atoms and hides them: two overrides per group', () => {
    expect(
      kinds({
        truth: [cards],
        predicted: [component('ProductCard', [atom('a', 1, 2, 3, 4), atom('n', 20, 21)])],
      }),
    ).toEqual(['split:unlabelled-atoms', 'hide:unlabelled-atoms']);
  });

  it('splits a whole variant at once, and each atom outside one alone', () => {
    const lump = component(
      'ProductCard',
      [atom('a', 1, 2, 3, 4), atom('n1', 20), atom('n2', 21), atom('n3', 22, 23)],
      [['a'], ['n1', 'n2'], ['n3']],
    );
    // n1 and n2 leave as one variant, n3 alone: two splits, each split-off group hidden.
    expect(kinds({ truth: [cards], predicted: [lump] })).toEqual([
      'split:unlabelled-atoms',
      'hide:unlabelled-atoms',
      'split:unlabelled-atoms',
      'hide:unlabelled-atoms',
    ]);
  });

  it('keeps the medoid: a mostly unlabelled component with a labelled atom loses that atom, then is hidden', () => {
    // The split-off piece carries a generated name, so it is renamed too.
    expect(
      kinds({ truth: [buttons], predicted: [component('Block', [atom('n', 20, 21, 22), atom('b', 5, 6)])] }),
    ).toEqual(['split:mixed-components', 'hide:not-a-component', 'rename:wrong-name']);
  });

  it('reports what no override can fix: missed components and instances in an atom that belongs elsewhere', () => {
    const result = estimate({
      truth: [cards, buttons],
      // Node 5, a button, is in the cards' atom: the panel cannot move one instance.
      predicted: [component('ProductCard', [atom('a', 1, 2, 3, 4, 5)])],
    });
    expect(correctionCount(result)).toBe(0);
    expect(result.missed).toEqual(['button']);
    expect(result.strayInstances).toBe(1);
  });

  it('reads a predictor without atoms as one atom, which no split divides', () => {
    const flat: PredictedCluster = { id: 'p', name: 'ProductCard', label: 'p', members: [1, 2, 3, 4, 20] };
    const result = estimate({ truth: [cards], predicted: [flat] });
    expect(correctionCount(result)).toBe(0);
    expect(result.strayInstances).toBe(1);
  });

  describe('name verdicts', () => {
    const block = component('Block', [atom('x', 9, 10)]);
    const verdict = (overrides: Partial<NameVerdict>): NameVerdict => ({
      component: { id: 'x', engineVersion: '0.10.0', name: 'Block', instances: [9, 10] },
      verdict: 'accepted',
      name: null,
      addedAs: null,
      reviewedBy: 'Reviewer',
      ...overrides,
    });

    it('accept an unlabelled component the reviewer accepted', () => {
      expect(kinds({ predicted: [block], verdicts: [verdict({})] })).toEqual([]);
    });

    it('rename one the reviewer renamed, and hide one they rejected', () => {
      expect(
        kinds({ predicted: [block], verdicts: [verdict({ verdict: 'renamed', name: 'Promo' })] }),
      ).toEqual(['rename:wrong-name']);
      expect(kinds({ predicted: [block], verdicts: [verdict({ verdict: 'not-component' })] })).toEqual([
        'hide:not-a-component',
      ]);
    });

    it('stop applying once the component changed: it is then judged by the labels alone', () => {
      const grown = component('Block', [atom('x', 9, 10, 11)]);
      expect(kinds({ predicted: [grown], verdicts: [verdict({})] })).toEqual(['hide:not-a-component']);
    });

    it('accept the name of a labelled component when a verdict on it still applies', () => {
      const accepted = verdict({
        component: { id: 'a', engineVersion: '0.10.0', name: 'Card', instances: [1, 2, 3, 4] },
      });
      expect(
        kinds({
          truth: [cards],
          predicted: [component('Card', [atom('a', 1, 2, 3, 4)])],
          verdicts: [accepted],
        }),
      ).toEqual([]);
    });
  });

  describe('rule sets (README, "Aligned with the written convention")', () => {
    const verdict = (overrides: Partial<NameVerdict>): NameVerdict => ({
      component: { id: 'x', engineVersion: '0.10.0', name: 'Block', instances: [9, 10] },
      verdict: 'accepted',
      name: null,
      addedAs: null,
      reviewedBy: 'Reviewer',
      ...overrides,
    });
    const under = (rules: CorrectionRuleSet, input: Partial<CorrectionInput>) =>
      estimateCorrections(
        { truth: [], predicted: [], verdicts: [], ...input },
        CORRECTION_RULES[rules],
      ).corrections.map((c) => `${c.kind}:${c.reason}`);
    // The engine renamed the component the reviewer judged: same id and instances, a name nobody judged.
    const renamedByEngine = component('Panel', [atom('x', 9, 10)]);

    it('keep a component an accepted or renamed verdict judged real, renaming it, once its name went stale', () => {
      for (const judged of [verdict({}), verdict({ verdict: 'renamed', name: 'Promo' })]) {
        expect(under('convention', { predicted: [renamedByEngine], verdicts: [judged] })).toEqual([
          'rename:wrong-name',
        ]);
        expect(under('task-26', { predicted: [renamedByEngine], verdicts: [judged] })).toEqual([
          'hide:not-a-component',
        ]);
      }
    });

    it('still hide a component the reviewer said is not one, whatever its name now', () => {
      expect(
        under('convention', {
          predicted: [renamedByEngine],
          verdicts: [verdict({ verdict: 'not-component' })],
        }),
      ).toEqual(['hide:not-a-component']);
    });

    it('let no verdict decide once the instances changed', () => {
      const grown = component('Block', [atom('x', 9, 10, 11)]);
      expect(under('convention', { predicted: [grown], verdicts: [verdict({})] })).toEqual([
        'hide:not-a-component',
      ]);
    });

    it('leave an unlabelled single instance with no verdict unjudged, and report it', () => {
      const single = component('Header', [atom('h', 30)]);
      const result = estimateCorrections(
        { truth: [], predicted: [single], verdicts: [] },
        CORRECTION_RULES.convention,
      );
      expect(correctionCount(result)).toBe(0);
      expect(result.unjudged).toEqual(['h']);
      expect(under('task-26', { predicted: [single] })).toEqual(['hide:not-a-component']);
    });

    it('still hide a single instance the reviewer rejected, and a repeated unlabelled one', () => {
      const single = component('Header', [atom('x', 9)]);
      const rejected = verdict({
        verdict: 'not-component',
        component: { id: 'x', engineVersion: '0.10.0', name: 'Header', instances: [9] },
      });
      expect(under('convention', { predicted: [single], verdicts: [rejected] })).toEqual([
        'hide:not-a-component',
      ]);
      expect(under('convention', { predicted: [component('Block', [atom('b', 9, 10)])] })).toEqual([
        'hide:not-a-component',
      ]);
    });

    it('split a one-instance unlabelled atom off a labelled component, and leave it unjudged', () => {
      const result = estimateCorrections(
        {
          truth: [cards],
          predicted: [component('ProductCard', [atom('a', 1, 2, 3, 4), atom('n', 20)])],
          verdicts: [],
        },
        CORRECTION_RULES.convention,
      );
      expect(result.corrections.map((c) => `${c.kind}:${c.reason}`)).toEqual(['split:unlabelled-atoms']);
      expect(result.unjudged).toEqual(['a']);
    });

    describe('default view', () => {
      const collapsed = (cluster: PredictedCluster): PredictedCluster => ({ ...cluster, section: 'unnamed' });

      it('needs no hide for an unlabelled component outside the main list', () => {
        expect(
          under('default-view', { predicted: [collapsed(component('Block', [atom('b', 9, 10)]))] }),
        ).toEqual([]);
        expect(
          under('convention', { predicted: [collapsed(component('Block', [atom('b', 9, 10)]))] }),
        ).toEqual(['hide:not-a-component']);
      });

      it('renames a labelled component it collapsed, even when its name is accepted, to bring it out', () => {
        const listItems = collapsed(component('ProductCard', [atom('a', 1, 2, 3, 4)]));
        expect(under('default-view', { truth: [cards], predicted: [listItems] })).toEqual([
          'rename:collapsed-component',
        ]);
        expect(under('convention', { truth: [cards], predicted: [listItems] })).toEqual([]);
      });

      it('needs no extra rename when a merge brings the collapsed piece out', () => {
        const pieces = [
          collapsed(component('ProductCard', [atom('a', 1, 2)])),
          collapsed(component('Block', [atom('b', 3, 4)])),
        ];
        expect(under('default-view', { truth: [cards], predicted: pieces })).toEqual([
          'merge:split-component',
        ]);
      });

      it('merges into a listed piece with an accepted name before a collapsed one', () => {
        const result = estimateCorrections(
          {
            truth: [cards],
            predicted: [
              collapsed(component('ProductCard', [atom('a', 1, 2)])),
              component('ProductCard', [atom('b', 3, 4)]),
            ],
            verdicts: [],
          },
          CORRECTION_RULES['default-view'],
        );
        expect(result.corrections).toEqual([
          { kind: 'merge', reason: 'split-component', component: 'b', truth: 'card' },
        ]);
      });

      it('renames a real component a verdict accepted when it is collapsed, and nothing for a rejected one', () => {
        const block = collapsed(component('Block', [atom('x', 9, 10)]));
        expect(under('default-view', { predicted: [block], verdicts: [verdict({})] })).toEqual([
          'rename:collapsed-component',
        ]);
        expect(
          under('default-view', { predicted: [block], verdicts: [verdict({ verdict: 'not-component' })] }),
        ).toEqual([]);
      });
    });
  });
});

describe('splitUnits', () => {
  it('moves a variant whose atoms all leave in one split, and every other leaving atom alone', () => {
    expect(
      splitUnits(new Set(['a', 'b', 'c']), [
        ['a', 'b'],
        ['c', 'd'],
      ]),
    ).toEqual([['a', 'b'], ['c']]);
    expect(
      splitUnits(new Set(['a', 'b', 'c', 'd']), [
        ['a', 'b'],
        ['c', 'd'],
      ]),
    ).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(splitUnits(new Set(), [['a', 'b']])).toEqual([]);
  });
});

describe('median', () => {
  it('takes the middle value, or the mean of the middle two', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([7])).toBe(7);
  });
});
