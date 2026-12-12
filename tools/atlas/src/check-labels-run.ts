import path from 'node:path';
import { baseLabelsAt, type BaseLabels } from './base-labels';
import { AtlasError } from './errors';
import { DEFAULT_PAGES_DIR, listFixtureDirs, loadFixture } from './fixtures';
import { checkLabels, type LabelProblem } from './label-check';
import { diffLabels, isAdditive, type LabelDiff } from './label-diff';
import { DEFAULT_EVAL_CORPUS_FILE, readEvalCorpus, readLabels } from './labels';
import { readNameVerdicts, readPageReview } from './review-files';

export interface PageLabelCheck {
  readonly slug: string;
  readonly inEvalCorpus: boolean;
  readonly components: number;
  readonly instances: number;
  /** Schema or snapshot-hash failure of the labels or of a review file beside them: it cannot be used at all. */
  readonly invalid: string | null;
  readonly problems: readonly LabelProblem[];
  /** Against the `against` ref, when one was given; null otherwise or when the file is invalid. */
  readonly diff: LabelDiff | null;
}

export interface CheckLabelsOptions {
  readonly pagesDir?: string;
  readonly corpusFile?: string;
  readonly page?: string | undefined;
  /**
   * A git ref (`main`) whose labels each page may only add to: a convention
   * change that widens what counts as a component must leave every component
   * already labelled as it was.
   */
  readonly against?: string | undefined;
}

/**
 * Checks every fixture that has a labels.json, in the eval corpus or not, so
 * a draft is caught before it is added to the corpus. A corpus page without
 * labels is reported too: the eval would refuse to run.
 */
export async function checkLabelFiles(options: CheckLabelsOptions = {}): Promise<PageLabelCheck[]> {
  const pagesDir = options.pagesDir ?? DEFAULT_PAGES_DIR;
  const corpus = await readEvalCorpus(options.corpusFile ?? DEFAULT_EVAL_CORPUS_FILE);
  const inCorpus = new Set(corpus.pages.map((page) => page.slug));
  const dirs = (await listFixtureDirs(pagesDir)).filter(
    (dir) => options.page === undefined || path.basename(dir) === options.page,
  );
  if (options.page !== undefined && dirs.length === 0) {
    throw new AtlasError('bad_args', `no fixture named ${options.page}`);
  }
  const base = options.against === undefined ? null : await baseLabelsAt(options.against);
  const checks = await Promise.all(dirs.map((dir) => checkPage(dir, inCorpus.has(path.basename(dir)), base)));
  return checks.filter((check): check is PageLabelCheck => check !== null);
}

async function checkPage(
  dir: string,
  inEvalCorpus: boolean,
  base: BaseLabels | null,
): Promise<PageLabelCheck | null> {
  const slug = path.basename(dir);
  const empty = { slug, inEvalCorpus, components: 0, instances: 0, problems: [], diff: null };
  let stored;
  try {
    // The review's files are validated with the labels: the eval reads all three.
    [stored] = await Promise.all([readLabels(dir), readPageReview(dir), readNameVerdicts(dir)]);
  } catch (error) {
    if (error instanceof AtlasError && (error.code === 'labels_invalid' || error.code === 'review_invalid'))
      return { ...empty, invalid: error.message };
    throw error;
  }
  if (!stored)
    return inEvalCorpus ? { ...empty, invalid: 'in the eval corpus but has no labels.json' } : null;
  const { snapshot } = await loadFixture(dir);
  const { components } = stored.labels;
  return {
    ...empty,
    components: components.length,
    instances: components.reduce((sum, component) => sum + component.instances.length, 0),
    invalid: null,
    problems: checkLabels(snapshot, stored.labels),
    diff: base === null ? null : diffLabels(await base.read(dir), stored.labels),
  };
}

/** Invalid, a mechanical problem, or (with `against`) a change that is not an addition. */
export const checkFails = (check: PageLabelCheck): boolean =>
  check.invalid !== null || check.problems.length > 0 || (check.diff !== null && !isAdditive(check.diff));

export const hasFailures = (checks: readonly PageLabelCheck[]): boolean => checks.some(checkFails);
