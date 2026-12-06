import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkLabelFiles, hasFailures } from './check-labels-run';
import { DEFAULT_PAGES_DIR, SNAPSHOT_FILE } from './fixtures';
import { LABELS_FILE } from './labels';

describe('checkLabelFiles on the committed corpus', () => {
  it('finds every labels file valid and free of mechanical problems', async () => {
    const checks = await checkLabelFiles();
    expect(checks.filter((check) => check.invalid !== null || check.problems.length > 0)).toEqual([]);
    expect(checks.every((check) => check.inEvalCorpus)).toBe(true);
  });
});

describe('checkLabelFiles against a git ref', () => {
  it('diffs each page against its committed labels', async () => {
    const [check] = await checkLabelFiles({ page: 'news-hn', against: 'HEAD' });
    expect(check?.diff?.violations).toEqual([]);
  });

  it('refuses a ref that names no commit', async () => {
    await expect(checkLabelFiles({ page: 'news-hn', against: 'no-such-ref-x' })).rejects.toThrow(
      /names no commit/,
    );
  });
});

describe('checkLabelFiles on scratch fixtures', () => {
  let root: string;
  let pagesDir: string;
  let corpusFile: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-check-labels-'));
    pagesDir = path.join(root, 'pages');
    corpusFile = path.join(root, 'eval-corpus.json');
    for (const slug of ['shop-books-toscrape', 'news-hn']) {
      await fs.mkdir(path.join(pagesDir, slug), { recursive: true });
      await fs.copyFile(
        path.join(DEFAULT_PAGES_DIR, slug, SNAPSHOT_FILE),
        path.join(pagesDir, slug, SNAPSHOT_FILE),
      );
    }
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const writeCorpus = (slugs: string[]) =>
    fs.writeFile(
      corpusFile,
      JSON.stringify({ pages: slugs.map((slug) => ({ slug, category: 'news', split: 'tuning' })) }),
    );

  it('reports a corpus page without labels and skips unlabelled pages outside the corpus', async () => {
    await writeCorpus(['news-hn']);
    const checks = await checkLabelFiles({ pagesDir, corpusFile });
    expect(checks.map(({ slug, invalid }) => ({ slug, invalid }))).toEqual([
      { slug: 'news-hn', invalid: 'in the eval corpus but has no labels.json' },
    ]);
    expect(hasFailures(checks)).toBe(true);
  });

  it('reports labels made on another snapshot as invalid', async () => {
    await writeCorpus([]);
    const labels = JSON.parse(
      await fs.readFile(path.join(DEFAULT_PAGES_DIR, 'shop-books-toscrape', LABELS_FILE), 'utf8'),
    ) as { snapshot: { sha256: string } };
    labels.snapshot.sha256 = 'b'.repeat(64);
    await fs.writeFile(path.join(pagesDir, 'shop-books-toscrape', LABELS_FILE), JSON.stringify(labels));

    const [check] = await checkLabelFiles({ pagesDir, corpusFile });
    expect(check?.invalid).toMatch(/made on another snapshot/);
  });

  it('refuses an unknown page', async () => {
    await writeCorpus([]);
    await expect(checkLabelFiles({ pagesDir, corpusFile, page: 'nope' })).rejects.toThrow(
      /no fixture named nope/,
    );
  });
});
