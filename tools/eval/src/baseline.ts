import { z } from 'zod';
import { BASELINE_PRECISION, DEFAULT_THRESHOLDS, type EvalThresholds } from './config';
import type { CorpusEvaluation, EvalPageResult, Scores } from './corpus';
import { EvalError } from './errors';

/**
 * `fixtures/eval-baseline.json`: the last accepted scores per page. A run is
 * judged against it; `--update-baseline` rewrites it after an intended change.
 */
export const BASELINE_VERSION = 1;

const score = z.number().min(-1).max(1);

export const baselineSchema = z.object({
  baselineVersion: z.literal(BASELINE_VERSION),
  /** Engine that produced the scores; informational, a new version is expected to move them. */
  engineVersion: z.string(),
  pages: z.record(
    z.string(),
    z.object({
      /** The scores hold only for these labels; after a label edit the page is re-baselined, not compared. */
      labelsSha256: z.string(),
      precision: score,
      recall: score,
      f1: score,
      ari: score,
    }),
  ),
});

export type Baseline = z.infer<typeof baselineSchema>;
export type BaselinePage = Baseline['pages'][string];

/** @throws EvalError `baseline_invalid` */
export function parseBaseline(value: unknown): Baseline {
  const parsed = baselineSchema.safeParse(value);
  if (!parsed.success) throw new EvalError('baseline_invalid', `invalid baseline: ${parsed.error.message}`);
  return parsed.data;
}

const round = (value: number): number => Number(value.toFixed(BASELINE_PRECISION));

const pageScores = (page: EvalPageResult): Scores => ({
  precision: page.evaluation.bcubed.precision,
  recall: page.evaluation.bcubed.recall,
  f1: page.evaluation.bcubed.f1,
  ari: page.evaluation.ari,
});

/**
 * The baseline after accepting `run`: its pages replace their entries, other
 * entries stay (so `--page x --update-baseline` touches only x). Pages sort by
 * slug so the file diffs cleanly.
 */
export function updatedBaseline(previous: Baseline | null, run: CorpusEvaluation): Baseline {
  const pages: Record<string, BaselinePage> = { ...previous?.pages };
  for (const page of run.pages) {
    const { precision, recall, f1, ari } = pageScores(page);
    pages[page.slug] = {
      labelsSha256: page.labelsSha256,
      precision: round(precision),
      recall: round(recall),
      f1: round(f1),
      ari: round(ari),
    };
  }
  const sorted = Object.fromEntries(Object.entries(pages).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return { baselineVersion: BASELINE_VERSION, engineVersion: run.engineVersion, pages: sorted };
}

export type PageComparison =
  | {
      readonly slug: string;
      readonly kind: 'compared';
      readonly f1: number;
      readonly baselineF1: number;
      readonly delta: number;
      readonly regressed: boolean;
    }
  /** Not in the baseline yet. */
  | { readonly slug: string; readonly kind: 'new'; readonly f1: number }
  /** The labels changed since the baseline was taken, so the old score measures something else. */
  | {
      readonly slug: string;
      readonly kind: 'labels-changed';
      readonly f1: number;
      readonly baselineF1: number;
    };

export interface BaselineComparison {
  readonly pages: readonly PageComparison[];
  /** Macro F1 over the compared pages, now and in the baseline; null when no page could be compared. */
  readonly overall: {
    readonly f1: number;
    readonly baselineF1: number;
    readonly delta: number;
    readonly regressed: boolean;
  } | null;
  /** True when the regression rule fails: exit non-zero. */
  readonly failed: boolean;
}

/**
 * The regression rule (plan §13): fail when the macro F1 over the pages both
 * runs share drops by more than `maxOverallF1Drop`, or any one page's F1 by
 * more than `maxPageF1Drop`. Pages that are new or whose labels changed are
 * reported but not judged; re-baselining them is a deliberate step.
 */
export function compareWithBaseline(
  run: CorpusEvaluation,
  baseline: Baseline,
  thresholds: EvalThresholds = DEFAULT_THRESHOLDS,
): BaselineComparison {
  const pages = run.pages.map((page): PageComparison => {
    const f1 = page.evaluation.bcubed.f1;
    const before = baseline.pages[page.slug];
    if (!before) return { slug: page.slug, kind: 'new', f1 };
    if (before.labelsSha256 !== page.labelsSha256) {
      return { slug: page.slug, kind: 'labels-changed', f1, baselineF1: before.f1 };
    }
    const delta = f1 - before.f1;
    return {
      slug: page.slug,
      kind: 'compared',
      f1,
      baselineF1: before.f1,
      delta,
      regressed: delta < -thresholds.maxPageF1Drop,
    };
  });

  const compared = pages.filter((page) => page.kind === 'compared');
  const overall = compared.length === 0 ? null : overallComparison(compared, thresholds);

  return {
    pages,
    overall,
    failed: (overall?.regressed ?? false) || compared.some((page) => page.regressed),
  };
}

function overallComparison(
  compared: readonly Extract<PageComparison, { kind: 'compared' }>[],
  thresholds: EvalThresholds,
): NonNullable<BaselineComparison['overall']> {
  const f1 = mean(compared.map((page) => page.f1));
  const baselineF1 = mean(compared.map((page) => page.baselineF1));
  const delta = f1 - baselineF1;
  return { f1, baselineF1, delta, regressed: delta < -thresholds.maxOverallF1Drop };
}

const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;
