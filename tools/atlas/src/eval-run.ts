import type { EngineSettings } from '@component-atlas/engine';
import {
  DEFAULT_THRESHOLDS,
  compareWithBaseline,
  evaluateCorpus,
  componentPredictor,
  parseBaseline,
  updatedBaseline,
  type Baseline,
  type BaselineComparison,
  type CorpusEvaluation,
  type EvalPageInput,
  type EvalThresholds,
  type Predictor,
} from '@component-atlas/eval';
import type { EvalSplit } from '@component-atlas/schema';
import path from 'node:path';
import { AtlasError } from './errors';
import { DEFAULT_PAGES_DIR, loadFixture } from './fixtures';
import {
  DEFAULT_BASELINE_FILE,
  DEFAULT_EVAL_CORPUS_FILE,
  readBaselineJson,
  readEvalCorpus,
  readLabels,
  writeJson,
} from './labels';
import { readNameVerdicts, readPageReview } from './review-files';

export interface EvalRunOptions {
  readonly pagesDir?: string;
  readonly corpusFile?: string;
  readonly baselineFile?: string;
  /** Evaluate one page of the eval corpus only. */
  readonly page?: string | undefined;
  /** Evaluate one split only: tuning runs never print held-out scores. */
  readonly split?: EvalSplit | undefined;
  /** Engine settings overrides, for sweeps and for the deliberately broken run in the tests. */
  readonly settings?: Partial<EngineSettings>;
  /** Defaults to the component engine with `settings`. */
  readonly predictor?: Predictor;
  readonly thresholds?: EvalThresholds;
}

export interface EvalRun {
  readonly evaluation: CorpusEvaluation;
  /** Null before the first baseline is recorded. */
  readonly baseline: Baseline | null;
  readonly comparison: BaselineComparison | null;
}

/**
 * Loads the eval corpus (manifest, snapshots, labels, and the review's draft
 * and name verdicts where a page has them), runs the predictor and
 * compares with the baseline. Reads only; `acceptBaseline` writes.
 */
export async function runEval(options: EvalRunOptions = {}): Promise<EvalRun> {
  const pagesDir = options.pagesDir ?? DEFAULT_PAGES_DIR;
  const corpus = await readEvalCorpus(options.corpusFile ?? DEFAULT_EVAL_CORPUS_FILE);
  const entries = corpus.pages.filter(
    (p) =>
      (options.page === undefined || p.slug === options.page) &&
      (options.split === undefined || p.split === options.split),
  );
  if (entries.length === 0) {
    throw new AtlasError(
      'bad_args',
      options.page !== undefined
        ? `${options.page} is not in the eval corpus`
        : options.split !== undefined
          ? `the eval corpus has no ${options.split} pages`
          : 'the eval corpus lists no pages',
    );
  }

  const inputs = await Promise.all(
    entries.map(async (entry): Promise<EvalPageInput> => {
      const dir = path.join(pagesDir, entry.slug);
      const [fixture, stored, review, verdicts] = await Promise.all([
        loadFixture(dir),
        readLabels(dir),
        readPageReview(dir),
        readNameVerdicts(dir),
      ]);
      if (!stored)
        throw new AtlasError('labels_invalid', `${entry.slug} is in the eval corpus but has no labels.json`);
      return {
        ...entry,
        snapshot: fixture.snapshot,
        labels: stored.labels,
        labelsSha256: stored.sha256,
        draftLabels: review?.draft,
        verdicts,
      };
    }),
  );

  const thresholds = options.thresholds ?? DEFAULT_THRESHOLDS;
  const evaluation = evaluateCorpus(
    inputs,
    options.predictor ?? componentPredictor(options.settings),
    thresholds,
  );
  const raw = await readBaselineJson(options.baselineFile ?? DEFAULT_BASELINE_FILE);
  const baseline = raw === null ? null : parseBaseline(raw);
  return {
    evaluation,
    baseline,
    comparison: baseline ? compareWithBaseline(evaluation, baseline, thresholds) : null,
  };
}

/** Records the run's scores as the new baseline; pages the run skipped keep theirs. */
export async function acceptBaseline(
  run: EvalRun,
  baselineFile: string = DEFAULT_BASELINE_FILE,
): Promise<void> {
  await writeJson(baselineFile, updatedBaseline(run.baseline, run.evaluation));
}
