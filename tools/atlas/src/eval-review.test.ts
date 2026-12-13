import { formatEvalReport, summariseGroups } from '@component-atlas/eval';
import type { PageLabels } from '@component-atlas/schema';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runEval } from './eval-run';
import { DEFAULT_PAGES_DIR, SNAPSHOT_FILE, loadFixture } from './fixtures';
import { LABELS_FILE, readLabels, writeLabels } from './labels';
import { highNamesToReview } from './name-review';
import { readNameVerdicts, readPageReview, writeNameVerdicts, writePageReview } from './review-files';

/**
 * The eval with reviewed data, on scratch copies of two committed pages (the
 * real label files are never written): one page reviewed with verdicts, one
 * still a draft. Both start from the page's draft: the one its review froze
 * when the committed page is reviewed (task 21's AI pass), else its labels.
 */
describe('pnpm atlas eval with reviewed labels and name verdicts', () => {
  const reviewedSlug = 'shop-books-toscrape';
  const draftSlug = 'news-hn';
  let root: string;
  let pagesDir: string;
  let corpusFile: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-eval-review-'));
    pagesDir = path.join(root, 'pages');
    corpusFile = path.join(root, 'eval-corpus.json');
    for (const slug of [reviewedSlug, draftSlug]) {
      await fs.mkdir(path.join(pagesDir, slug), { recursive: true });
      await fs.copyFile(
        path.join(DEFAULT_PAGES_DIR, slug, SNAPSHOT_FILE),
        path.join(pagesDir, slug, SNAPSHOT_FILE),
      );
      const review = await readPageReview(path.join(DEFAULT_PAGES_DIR, slug));
      if (review === null) {
        await fs.copyFile(
          path.join(DEFAULT_PAGES_DIR, slug, LABELS_FILE),
          path.join(pagesDir, slug, LABELS_FILE),
        );
      } else {
        await writeLabels(path.join(pagesDir, slug), review.draft);
      }
    }
    await fs.writeFile(
      corpusFile,
      JSON.stringify({
        pages: [
          { slug: reviewedSlug, category: 'shop', split: 'tuning' },
          { slug: draftSlug, category: 'news', split: 'tuning' },
        ],
      }),
    );
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const run = () => runEval({ pagesDir, corpusFile, baselineFile: path.join(root, 'baseline.json') });

  it('prints no review tables while every page is a draft without verdicts', async () => {
    const { evaluation, comparison } = await run();
    const report = formatEvalReport(evaluation, comparison);
    expect(report).not.toContain('High names, reviewed');
    expect(report).not.toContain('Review effect');
    expect(evaluation.pages.every((page) => page.nameReview?.accepted === 0)).toBe(true);
  });

  it('counts reviewed labels and verdicts, and leaves draft pages unreviewed', async () => {
    const dir = path.join(pagesDir, reviewedSlug);
    const stored = await readLabels(dir);
    if (stored === null) throw new Error('no labels');
    const draft = stored.labels;
    const [dropped, ...kept] = draft.components;
    const reviewed: PageLabels = { ...draft, components: kept, status: 'reviewed', reviewedBy: 'Reviewer' };
    await writeLabels(dir, reviewed);
    await writePageReview(dir, {
      reviewVersion: 1,
      draft,
      draftSha256: stored.sha256,
      items: {},
      checked: kept.map((component) => component.id).sort(),
    });
    const { snapshot } = await loadFixture(dir);
    const toJudge = highNamesToReview(snapshot, reviewed, []);
    expect(toJudge.components.length).toBeGreaterThan(0);
    await writeNameVerdicts(
      dir,
      toJudge.components.map((candidate, index) => ({
        component: {
          id: candidate.id,
          engineVersion: toJudge.engineVersion,
          name: candidate.name,
          instances: [...candidate.instances],
        },
        verdict: index === 0 ? 'not-component' : 'accepted',
        name: null,
        addedAs: null,
        reviewedBy: 'Reviewer',
      })),
    );

    const { evaluation, comparison } = await run();
    const [page, draftPage] = evaluation.pages;
    expect(page?.nameReview?.unreviewed).toBe(0);
    expect(page?.nameReview?.rejected).toBeGreaterThanOrEqual(1);
    expect((page?.nameReview?.accepted ?? 0) + (page?.nameReview?.rejected ?? 0)).toBe(
      page?.nameReview?.high,
    );
    expect(draftPage?.nameReview?.unreviewed).toBe(draftPage?.nameReview?.high);
    expect(page?.reviewEffect?.changes).toMatchObject({
      removed: 1,
      instancesRemoved: dropped?.instances.length,
    });

    const report = formatEvalReport(evaluation, comparison);
    expect(report).toContain('High names, reviewed');
    expect(report).toContain('Review effect, draft → reviewed');
  });

  it('reports an AI pass apart from human reviews, and never prints it as plain "reviewed"', async () => {
    const dir = path.join(pagesDir, reviewedSlug);
    const stored = await readLabels(dir);
    if (stored === null) throw new Error('no labels');
    await writeLabels(dir, {
      ...stored.labels,
      status: 'reviewed',
      reviewedBy: 'Claude (AI pass)',
      reviewerKind: 'ai',
    });

    const { evaluation, comparison } = await run();
    expect(evaluation.pages.map((page) => page.reviewerKind)).toEqual(['ai', null]);
    const groups = summariseGroups(evaluation.pages);
    expect(groups['ai-reviewed']?.pages).toBe(1);
    expect(groups['human-reviewed']).toBeNull();
    expect(groups.draft?.pages).toBe(1);
    const report = formatEvalReport(evaluation, comparison);
    expect(report).toMatch(new RegExp(`^${reviewedSlug}\\s+tuning\\s+AI review\\s`, 'm'));
    expect(report).toContain('reviewed labels (AI pass)');
  });

  it('flags the verdicts of a component the engine changed as stale', async () => {
    const dir = path.join(pagesDir, reviewedSlug);
    const stored = await readLabels(dir);
    if (stored === null) throw new Error('no labels');
    const reviewed: PageLabels = { ...stored.labels, status: 'reviewed', reviewedBy: 'Reviewer' };
    await writeLabels(dir, reviewed);
    const { snapshot } = await loadFixture(dir);
    const toJudge = highNamesToReview(snapshot, reviewed, []);
    const [first] = toJudge.components;
    if (!first) throw new Error('nothing to judge');
    await writeNameVerdicts(dir, [
      {
        // As if judged on an engine that reported one more instance.
        component: {
          id: first.id,
          engineVersion: '0.0.1',
          name: first.name,
          instances: [...first.instances, 1],
        },
        verdict: 'accepted',
        name: null,
        addedAs: null,
        reviewedBy: 'Reviewer',
      },
    ]);
    const again = highNamesToReview(snapshot, reviewed, await readNameVerdicts(dir));
    expect(again.components.find((c) => c.id === first.id)?.resolution).toBe('stale');
    const { evaluation } = await run();
    expect(evaluation.pages[0]?.nameReview?.stale).toBe(1);
  });

  it('shows engine names only after the labels are reviewed', async () => {
    const dir = path.join(pagesDir, reviewedSlug);
    const stored = await readLabels(dir);
    const { snapshot } = await loadFixture(dir);
    if (stored === null) throw new Error('no labels');
    expect(() => highNamesToReview(snapshot, stored.labels, [])).toThrow(/reviewed/);
  });
});
