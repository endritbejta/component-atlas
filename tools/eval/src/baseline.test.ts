import { describe, expect, it } from 'vitest';
import { compareWithBaseline, parseBaseline, updatedBaseline, type Baseline } from './baseline';
import { DEFAULT_THRESHOLDS } from './config';
import type { CorpusEvaluation, EvalPageResult } from './corpus';
import { REPORTED_RULES, estimateUnderEveryRuleSet } from './corrections';
import { EvalError } from './errors';
import { evaluatePage } from './page';

/** One true pair: predicted whole (F1 1) or not at all (F1 ⅔). */
function pageWithF1(slug: string, perfect: boolean, labelsSha256 = 'labels-v1'): EvalPageResult {
  const truth = [{ id: 't', members: [1, 2], name: 'Card', synonyms: [], category: 'card' as const }];
  const predicted = perfect ? [{ id: 'p', members: [1, 2], label: 'div' }] : [];
  const corrections = estimateUnderEveryRuleSet({ truth, predicted, verdicts: [] });
  return {
    slug,
    category: 'test',
    split: 'tuning',
    status: 'draft',
    reviewerKind: null,
    labelsSha256,
    truth,
    predicted,
    evaluation: evaluatePage(truth, predicted),
    verdicts: [],
    nameReview: null,
    reviewEffect: null,
    corrections: corrections[REPORTED_RULES],
    correctionsByRules: corrections,
  };
}

const run = (...pages: EvalPageResult[]): CorpusEvaluation => ({ engineVersion: '0.1.0', pages });

const baselineOf = (f1ByPage: Record<string, number>, labelsSha256 = 'labels-v1'): Baseline => ({
  baselineVersion: 1,
  engineVersion: '0.1.0',
  pages: Object.fromEntries(
    Object.entries(f1ByPage).map(([slug, f1]) => [
      slug,
      { labelsSha256, precision: 1, recall: 1, f1, ari: 1 },
    ]),
  ),
});

// Predicting nothing for one true pair: P 1, R ½, F1 ⅔.
const MISSED_F1 = 2 / 3;

describe('the regression rule', () => {
  it('passes when every page holds its score', () => {
    const comparison = compareWithBaseline(run(pageWithF1('a', true)), baselineOf({ a: 1 }));
    expect(comparison.failed).toBe(false);
    expect(comparison.overall).toMatchObject({ f1: 1, baselineF1: 1, delta: 0, regressed: false });
  });

  it('fails when one page drops by more than 0.05', () => {
    const comparison = compareWithBaseline(
      run(
        pageWithF1('a', false),
        ...['b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map((s) => pageWithF1(s, true)),
      ),
      baselineOf({ a: MISSED_F1 + 0.06, b: 1, c: 1, d: 1, e: 1, f: 1, g: 1, h: 1, i: 1, j: 1 }),
    );
    expect(comparison.pages[0]).toMatchObject({ slug: 'a', kind: 'compared', regressed: true });
    // 0.06 over ten pages is a 0.006 overall drop: the page rule alone fails the run.
    expect(comparison.overall?.regressed).toBe(false);
    expect(comparison.failed).toBe(true);
  });

  it('tolerates a single-page drop of exactly the allowance', () => {
    const comparison = compareWithBaseline(
      run(pageWithF1('a', false)),
      baselineOf({ a: MISSED_F1 + DEFAULT_THRESHOLDS.maxPageF1Drop - 1e-9 }),
    );
    // One page is also the whole corpus, so only the page verdict is in question here.
    expect(comparison.pages[0]).toMatchObject({ kind: 'compared', regressed: false });
  });

  it('fails when the macro F1 drops by more than 0.02 although no page drops by 0.05', () => {
    const pages = ['a', 'b', 'c'].map((slug) => pageWithF1(slug, false));
    const comparison = compareWithBaseline(
      run(...pages),
      baselineOf({ a: MISSED_F1 + 0.03, b: MISSED_F1 + 0.03, c: MISSED_F1 + 0.03 }),
    );
    expect(comparison.pages.every((page) => page.kind === 'compared' && !page.regressed)).toBe(true);
    expect(comparison.overall?.regressed).toBe(true);
    expect(comparison.failed).toBe(true);
  });

  it('reports new and relabelled pages without judging them', () => {
    const comparison = compareWithBaseline(
      run(pageWithF1('fresh', false), pageWithF1('edited', false, 'labels-v2')),
      baselineOf({ edited: 1 }),
    );
    expect(comparison.pages.map((page) => page.kind)).toEqual(['new', 'labels-changed']);
    expect(comparison.overall).toBeNull();
    expect(comparison.failed).toBe(false);
  });
});

describe('the baseline file', () => {
  it('records rounded scores per page, sorted by slug', () => {
    const baseline = updatedBaseline(null, run(pageWithF1('b', false), pageWithF1('a', true)));
    expect(Object.keys(baseline.pages)).toEqual(['a', 'b']);
    expect(baseline.pages.b).toEqual({
      labelsSha256: 'labels-v1',
      precision: 1,
      recall: 0.5,
      f1: 0.6667,
      ari: 0,
    });
  });

  it('keeps pages the run did not evaluate', () => {
    const previous = baselineOf({ other: 0.5 });
    expect(Object.keys(updatedBaseline(previous, run(pageWithF1('a', true))).pages)).toEqual(['a', 'other']);
  });

  it('rejects a malformed file with a typed error', () => {
    expect(() => parseBaseline({ baselineVersion: 1, pages: {} })).toThrow(EvalError);
    expect(parseBaseline(baselineOf({ a: 1 }))).toEqual(baselineOf({ a: 1 }));
  });
});
