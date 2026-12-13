import {
  DEFAULT_PAGES_DIR,
  NAME_VERDICTS_FILE,
  REVIEW_FILE,
  readLabels,
  readNameVerdicts,
  readPageReview,
  writeLabels,
} from '@component-atlas/atlas';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readReviewItems } from '@component-atlas/atlas';
import { FixtureStore } from '../server/fixture-store';
import { ReviewService } from '../server/review-service';
import type { ReviewApi } from './api';
import { ReviewPlanError, applyLabelPlan, applyVerdictPlan } from './apply';
import { reviewPlanSchema, type ReviewPlan } from './plan';

/**
 * The review pass against the server's own review service (the routes are a
 * thin layer over it), on a scratch copy of a committed page: every save goes
 * through the same validation as the app's.
 */
describe('pnpm label:apply', () => {
  const slug = 'docs-svelte';
  let root: string;
  let dir: string;
  let api: ReviewApi;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-review-pass-'));
    dir = path.join(root, 'pages', slug);
    await fs.cp(path.join(DEFAULT_PAGES_DIR, slug), dir, { recursive: true });
    await restoreDraft(dir);
    const corpusFile = path.join(root, 'eval-corpus.json');
    await fs.writeFile(corpusFile, JSON.stringify({ pages: [{ slug, category: 'docs', split: 'tuning' }] }));
    const service = new ReviewService(
      await FixtureStore.open(path.join(root, 'pages'), corpusFile),
      await readReviewItems(),
    );
    api = {
      open: (page) => service.open(page),
      save: (page, body) => service.save(page, body),
      addComponent: (page, body) => service.addComponent(page, body),
      names: (page) => service.names(page),
    };
  });

  /**
   * The committed page may be reviewed already (task 21's AI pass): start from
   * the draft its review froze, with no review or verdicts, as a review does.
   */
  async function restoreDraft(pageDir: string): Promise<void> {
    const review = await readPageReview(pageDir);
    if (review === null) return;
    await writeLabels(pageDir, review.draft);
    await fs.rm(path.join(pageDir, REVIEW_FILE));
    await fs.rm(path.join(pageDir, NAME_VERDICTS_FILE), { force: true });
  }

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const plan = (overrides: Partial<ReviewPlan['labels']> = {}, names?: ReviewPlan['names']): ReviewPlan =>
    reviewPlanSchema.parse({
      reviewPlanVersion: 1,
      page: slug,
      reviewer: { name: 'Claude (AI pass)', kind: 'ai' },
      labels: {
        items: {
          'docs-svelte-sidebar-link-node': { outcome: 'kept', note: 'The a and the li are one box.' },
          'docs-svelte-left-out': { outcome: 'kept', note: 'One-off links.' },
        },
        edits: [],
        ...overrides,
      },
      names,
    });

  it('marks the page reviewed as an AI pass, with every item decided and every component confirmed', async () => {
    const result = await applyLabelPlan(
      api,
      plan({
        edits: [
          {
            op: 'rename',
            component: 'top-nav',
            name: 'Header',
            reason: 'It holds the logo and the search too.',
          },
          {
            op: 'synonyms',
            component: 'header',
            synonyms: ['NavBar', 'TopBar'],
            reason: 'Both describe it.',
          },
          { op: 'delete', component: 'pager', reason: 'A one-off pair of links.' },
        ],
      }),
    );
    expect(result).toMatchObject({ items: { kept: 2, changed: 0 }, components: 11 });
    expect(result.written).toEqual(['labels', 'review']);

    const stored = await readLabels(dir);
    expect(stored?.labels).toMatchObject({
      status: 'reviewed',
      reviewedBy: 'Claude (AI pass)',
      reviewerKind: 'ai',
    });
    expect(stored?.labels.components.find((c) => c.id === 'header')?.synonyms).toEqual(['NavBar', 'TopBar']);
    expect(stored?.labels.notes).toContain('AI review (Claude (AI pass)) changed the draft:');
    expect(stored?.labels.notes).toContain('- deleted pager: A one-off pair of links.');
    const review = await readPageReview(dir);
    expect(review?.draft.components.map((c) => c.id)).toContain('pager');
    expect(review?.checked).toHaveLength(11);
    expect(review?.items['docs-svelte-left-out']).toEqual({ outcome: 'kept', note: 'One-off links.' });
  });

  it('adds through add-component, which refuses a node another component holds', async () => {
    const adding = (selector: string) =>
      plan({
        edits: [
          {
            op: 'add',
            id: 'pager-link',
            name: 'PagerLink',
            synonyms: [],
            category: 'navigation',
            source: { kind: 'selector', selector },
            reason: 'Previous and next links.',
          },
        ],
      });
    await expect(applyLabelPlan(api, adding('nav a'))).rejects.toThrow(/already/);
    expect((await readLabels(dir))?.labels.status).toBe('draft');
    expect(await readPageReview(dir)).toBeNull();
  });

  it('refuses a plan that leaves an item open, names an unknown component, or changes nothing', async () => {
    await expect(applyLabelPlan(api, plan({ items: {} }))).rejects.toThrow(/no decision on item/);
    await expect(
      applyLabelPlan(api, plan({ edits: [{ op: 'delete', component: 'nope', reason: 'x' }] })),
    ).rejects.toThrow(ReviewPlanError);
    await expect(
      applyLabelPlan(
        api,
        plan({ edits: [{ op: 'category', component: 'pager', category: 'navigation', reason: 'x' }] }),
      ),
    ).rejects.toThrow(/changes nothing/);
    expect(await readPageReview(dir)).toBeNull();
  });

  /**
   * A label pass that leaves a High component unmatched, so the name pass has
   * something to judge whatever the engine version: deleting the label a High
   * component matches does that without relying on the engine's misses.
   */
  const unmatchingPlan = (): ReviewPlan =>
    plan({ edits: [{ op: 'delete', component: 'icon-button', reason: 'Left for the name pass to judge.' }] });

  it('runs the label pass once, then gives a verdict on every unmatched High component', async () => {
    await applyLabelPlan(api, unmatchingPlan());
    await expect(applyLabelPlan(api, unmatchingPlan())).rejects.toThrow(/reviewed already/);

    const listed = await api.names(slug);
    expect(listed.components.length).toBeGreaterThan(0);
    const [first, ...rest] = listed.components;
    if (!first) throw new Error('nothing to judge');
    await expect(
      applyVerdictPlan(api, plan({}, { engineVersion: listed.engineVersion, verdicts: [] })),
    ).rejects.toThrow(/no verdict for/);

    const verdicts = [
      { component: first.id, engineName: first.name, verdict: 'not-component', note: 'A layout wrapper.' },
      ...rest.map((c) => ({ component: c.id, engineName: c.name, verdict: 'accepted' })),
    ];
    const result = await applyVerdictPlan(
      api,
      plan({}, reviewPlanSchema.shape.names.parse({ engineVersion: listed.engineVersion, verdicts })),
    );
    expect(result.counts).toEqual({ accepted: rest.length, renamed: 0, 'not-component': 1 });
    const stored = await readNameVerdicts(dir);
    expect(stored).toHaveLength(listed.components.length);
    expect(stored.every((v) => v.reviewerKind === 'ai' && v.reviewedBy === 'Claude (AI pass)')).toBe(true);
    expect(stored.find((v) => v.component.id === first.id)?.note).toBe('A layout wrapper.');
  });

  it('adds a real component from its verdict once, and a re-run only refreshes the note', async () => {
    await applyLabelPlan(api, unmatchingPlan());
    const listed = await api.names(slug);
    const [first, ...rest] = listed.components;
    if (!first) throw new Error('nothing to judge');
    const names = (note: string) =>
      reviewPlanSchema.shape.names.parse({
        engineVersion: listed.engineVersion,
        verdicts: [
          {
            component: first.id,
            engineName: first.name,
            verdict: 'accepted',
            add: { category: 'indicator', synonyms: [] },
            note,
          },
          ...rest.map((c) => ({ component: c.id, engineName: c.name, verdict: 'accepted' })),
        ],
      });

    const result = await applyVerdictPlan(api, plan({}, names('Real.')));
    expect(result.added).toHaveLength(1);
    const componentsAfterAdd = (await api.open(slug)).page.labels.components.length;

    const rerun = await applyVerdictPlan(api, plan({}, names('Real, and the note was corrected.')));
    expect(rerun.added).toEqual([]);
    expect((await api.open(slug)).page.labels.components).toHaveLength(componentsAfterAdd);
    const stored = (await readNameVerdicts(dir)).find((v) => v.component.id === first.id);
    expect(stored?.note).toBe('Real, and the note was corrected.');
    expect(stored?.addedAs).toBe(result.added[0]);
  });
});
