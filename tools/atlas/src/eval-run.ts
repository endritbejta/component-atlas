import type { EngineSettings } from '@component-atlas/engine';
import {
  DEFAULT_THRESHOLDS,
  compareWithBaseline,
  evaluateCorpus,
  exactAtomPredictor,
  parseBaseline,
  updatedBaseline,
  type Baseline,
  type BaselineComparison,
  type CorpusEvaluation,
  type EvalPageInput,
  type EvalThresholds,
  type Predictor,
} from '@component-atlas/eval';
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

export interface EvalRunOptions {
  readonly pagesDir?: string;
  readonly corpusFile?: string;
  readonly baselineFile?: string;
  /** Evaluate one page of the eval corpus only. */
  readonly page?: string | undefined;
  /** Engine settings overrides, for sweeps and for the deliberately broken run in the tests. */
  readonly settings?: Partial<EngineSettings>;
  /** Defaults to the exact-atom engine with `settings`. */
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
 * Loads the eval corpus (manifest, snapshots, labels), runs the predictor and
 * compares with the baseline. Reads only; `acceptBaseline` writes.
 */
export async function runEval(options: EvalRunOptions = {}): Promise<EvalRun> {
  const pagesDir = options.pagesDir ?? DEFAULT_PAGES_DIR;
  const corpus = await readEvalCorpus(options.corpusFile ?? DEFAULT_EVAL_CORPUS_FILE);
  const entries =
    options.page === undefined ? corpus.pages : corpus.pages.filter((p) => p.slug === options.page);
  if (entries.length === 0) {
    throw new AtlasError(
      'bad_args',
      options.page === undefined
        ? 'the eval corpus lists no pages'
        : `${options.page} is not in the eval corpus`,
    );
  }

  const inputs = await Promise.all(
    entries.map(async (entry): Promise<EvalPageInput> => {
      const dir = path.join(pagesDir, entry.slug);
      const [fixture, stored] = await Promise.all([loadFixture(dir), readLabels(dir)]);
      if (!stored)
        throw new AtlasError('labels_invalid', `${entry.slug} is in the eval corpus but has no labels.json`);
      return { ...entry, snapshot: fixture.snapshot, labels: stored.labels, labelsSha256: stored.sha256 };
    }),
  );

  const thresholds = options.thresholds ?? DEFAULT_THRESHOLDS;
  const evaluation = evaluateCorpus(
    inputs,
    options.predictor ?? exactAtomPredictor(options.settings),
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
