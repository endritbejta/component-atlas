import path from 'node:path';
import { AtlasError } from './errors';
import { DEFAULT_PAGES_DIR, listFixtureDirs, loadFixture } from './fixtures';
import { checkLabels, type LabelProblem } from './label-check';
import { DEFAULT_EVAL_CORPUS_FILE, readEvalCorpus, readLabels } from './labels';

export interface PageLabelCheck {
  readonly slug: string;
  readonly inEvalCorpus: boolean;
  readonly components: number;
  readonly instances: number;
  /** Schema or snapshot-hash failure: the file cannot be used at all. */
  readonly invalid: string | null;
  readonly problems: readonly LabelProblem[];
}

export interface CheckLabelsOptions {
  readonly pagesDir?: string;
  readonly corpusFile?: string;
  readonly page?: string | undefined;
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
  const checks = await Promise.all(dirs.map((dir) => checkPage(dir, inCorpus.has(path.basename(dir)))));
  return checks.filter((check): check is PageLabelCheck => check !== null);
}

async function checkPage(dir: string, inEvalCorpus: boolean): Promise<PageLabelCheck | null> {
  const slug = path.basename(dir);
  const empty = { slug, inEvalCorpus, components: 0, instances: 0, problems: [] };
  let stored;
  try {
    stored = await readLabels(dir);
  } catch (error) {
    if (error instanceof AtlasError && error.code === 'labels_invalid')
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
  };
}

export const hasFailures = (checks: readonly PageLabelCheck[]): boolean =>
  checks.some((check) => check.invalid !== null || check.problems.length > 0);
