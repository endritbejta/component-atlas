import {
  LABELS_VERSION,
  evalCorpusSchema,
  pageLabelsSchema,
  type EvalCorpus,
  type PageLabels,
  type Snapshot,
} from '@component-atlas/schema';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { AtlasError } from './errors';
import { REPO_ROOT, SNAPSHOT_FILE } from './fixtures';

/** Ground truth beside the snapshot in a fixture directory. */
export const LABELS_FILE = 'labels.json';
/** Which labelled pages are evaluated, and which are held out from tuning. */
export const DEFAULT_EVAL_CORPUS_FILE = path.join(REPO_ROOT, 'fixtures/eval-corpus.json');
export const DEFAULT_BASELINE_FILE = path.join(REPO_ROOT, 'fixtures/eval-baseline.json');

const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');

/** Identity of a fixture's frozen snapshot: the hash of the file as committed. */
export async function snapshotSha256(dir: string): Promise<string> {
  return sha256(await readBytes(path.join(dir, SNAPSHOT_FILE)));
}

export interface StoredLabels {
  readonly labels: PageLabels;
  /** sha256 of the file's bytes: the baseline keys its scores on it. */
  readonly sha256: string;
}

/**
 * Reads and validates `<dir>/labels.json`; null when the page has none yet.
 * @throws AtlasError `labels_invalid` when the file is malformed or was made on another snapshot
 */
export async function readLabels(dir: string): Promise<StoredLabels | null> {
  const file = path.join(dir, LABELS_FILE);
  let bytes: Buffer;
  try {
    bytes = await fs.readFile(file);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw new AtlasError('fixture_unreadable', `Cannot read ${relative(file)}`, { cause: error });
  }
  const labels = parseLabels(parseJson(bytes, file), file);
  const snapshot = await snapshotSha256(dir);
  if (labels.snapshot.sha256 !== snapshot) {
    throw new AtlasError(
      'labels_invalid',
      `${relative(file)} was made on another snapshot (sha256 ${labels.snapshot.sha256.slice(0, 12)}…, ` +
        `now ${snapshot.slice(0, 12)}…); its node indices no longer apply`,
    );
  }
  return { labels, sha256: sha256(bytes) };
}

/**
 * Validates and writes `<dir>/labels.json`, refusing labels made on another
 * snapshot. Returns the stored file's hash.
 */
export async function writeLabels(dir: string, labels: PageLabels): Promise<string> {
  const file = path.join(dir, LABELS_FILE);
  const valid = parseLabels(labels, file);
  if (valid.snapshot.sha256 !== (await snapshotSha256(dir))) {
    throw new AtlasError('labels_invalid', `${relative(file)}: labels reference another snapshot`);
  }
  const text = serialiseLabels(valid);
  await fs.writeFile(file, text);
  return sha256(text);
}

/** Labels with no components for a fixture: where the labelling tool starts. */
export async function emptyLabels(dir: string, snapshot: Snapshot): Promise<PageLabels> {
  return {
    labelsVersion: LABELS_VERSION,
    snapshot: {
      sha256: await snapshotSha256(dir),
      nodeCount: snapshot.nodes.length,
      extractorVersion: snapshot.meta.extractorVersion,
    },
    status: 'draft',
    reviewedBy: null,
    components: [],
    notes: '',
  };
}

/**
 * Two-space JSON with each instance and synonym list on one line: a component
 * reads as a few lines and a review shows which instances moved.
 */
export const serialiseLabels = (labels: PageLabels): string => formatJson(labels);

/** The labels' JSON layout for any file beside them: two spaces, scalar lists on one line. */
export function formatJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2).replace(FLAT_ARRAY, (_, list: string) => `[${list.replace(/,\s+/g, ', ')}]`)}\n`;
}

/** A JSON array of numbers or strings only, spread over lines by `JSON.stringify`. */
const SCALAR = String.raw`(?:\d+|"(?:[^"\\]|\\.)*")`;
const FLAT_ARRAY = new RegExp(String.raw`\[\s+(${SCALAR}(?:,\s+${SCALAR})*)\s+\]`, 'g');

/** @throws AtlasError `labels_invalid` when the eval corpus manifest is malformed */
export async function readEvalCorpus(file: string = DEFAULT_EVAL_CORPUS_FILE): Promise<EvalCorpus> {
  const parsed = evalCorpusSchema.safeParse(parseJson(await readBytes(file), file));
  if (!parsed.success) throw new AtlasError('labels_invalid', `${relative(file)}: ${parsed.error.message}`);
  return parsed.data;
}

/** The baseline file's JSON, or null before the first `--update-baseline`. */
export async function readBaselineJson(file: string = DEFAULT_BASELINE_FILE): Promise<unknown> {
  try {
    return parseJson(await fs.readFile(file), file);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

export async function writeJson(file: string, value: unknown): Promise<void> {
  await fs.writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** @throws AtlasError `labels_invalid`, listing each problem with its path; `source` names the input in the message */
export function parseLabels(value: unknown, source: string): PageLabels {
  const parsed = pageLabelsSchema.safeParse(value);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new AtlasError('labels_invalid', `${relative(source)}: ${issues}`);
  }
  return parsed.data;
}

function parseJson(bytes: Buffer, file: string): unknown {
  try {
    return JSON.parse(bytes.toString('utf8'));
  } catch (error) {
    throw new AtlasError('labels_invalid', `${relative(file)} is not valid JSON`, { cause: error });
  }
}

async function readBytes(file: string): Promise<Buffer> {
  try {
    return await fs.readFile(file);
  } catch (error) {
    throw new AtlasError('fixture_unreadable', `Cannot read ${relative(file)}`, { cause: error });
  }
}

const isNotFound = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

const relative = (file: string): string => path.relative(process.cwd(), file) || file;
