import { compareWithBaseline, summarise, updatedBaseline } from '@component-atlas/eval';
import { describe, expect, it } from 'vitest';
import { runEval } from './eval-run';

/**
 * The regression rule on the real labelled corpus. These runs read the
 * committed labels, so they also check that every labels file still fits
 * its snapshot.
 */
describe('pnpm atlas eval', () => {
  it('passes the current engine against the committed baseline', async () => {
    const run = await runEval();
    expect(run.baseline).not.toBeNull();
    expect(run.comparison?.failed).toBe(false);
  });

  it('fails a deliberately broken engine', async () => {
    // A broken PR: the shape hash ignores children, so every `div` looks alike and unrelated nodes merge.
    // (Disabling run-length collapsing is not enough: on this corpus it moves macro F1 by under 0.01.)
    const good = await runEval();
    const broken = await runEval({ settings: { shapeHashDepth: 0 } });

    // Compared with a baseline of the good run, not the committed file, so editing labels cannot flip this test.
    const comparison = compareWithBaseline(broken.evaluation, updatedBaseline(null, good.evaluation));
    expect(comparison.failed).toBe(true);
    expect(comparison.overall?.regressed).toBe(true);
    expect(
      comparison.pages.filter((page) => page.kind === 'compared' && page.regressed).length,
    ).toBeGreaterThan(0);
    expect(summarise(broken.evaluation.pages)?.macro.f1).toBeLessThan(
      summarise(good.evaluation.pages)?.macro.f1 ?? 0,
    );
  });

  it('evaluates a single page on request', async () => {
    const run = await runEval({ page: 'news-hn' });
    expect(run.evaluation.pages.map((page) => page.slug)).toEqual(['news-hn']);
  });

  it('evaluates one split on request', async () => {
    const corpus = await runEval({ split: 'held-out' });
    const all = await runEval();
    const heldOut = all.evaluation.pages.filter((page) => page.split === 'held-out').map((page) => page.slug);
    expect(corpus.evaluation.pages.map((page) => page.slug)).toEqual(heldOut);
    expect(heldOut.length).toBeGreaterThan(0);
  });

  it('rejects a page outside the eval corpus', async () => {
    // Every captured page is in the corpus now, so the example is a slug no fixture has.
    await expect(runEval({ page: 'shop-unlisted' })).rejects.toThrow(
      'shop-unlisted is not in the eval corpus',
    );
  });
});
