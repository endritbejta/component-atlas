import {
  AtlasError,
  addToLabels,
  formatJson,
  highNamesToReview,
  newProblems,
  readLabels,
  readNameVerdicts,
  readPageReview,
  serialiseLabels,
  snapshotDom,
  writeLabels,
  writeNameVerdicts,
  writePageReview,
  type NameReviewList,
} from '@component-atlas/atlas';
import {
  PAGE_REVIEW_VERSION,
  type NameVerdict,
  type PageLabels,
  type PageReview,
  type ReviewItem,
} from '@component-atlas/schema';
import type {
  AddComponentResult,
  NamesData,
  ReviewOverview,
  ReviewPageData,
  ReviewPageSummary,
  ReviewSaveResult,
} from '../shared/protocol';
import { pageProgress, type Progress } from '../shared/review-queue';
import type { FixtureStore } from './fixture-store';
import { addComponentBodySchema, parseBody, reviewSaveBodySchema } from './requests';

/**
 * The review workflow's server side: opening a page for review, saving what
 * the reviewer did, adding components through `add-component`'s rules, and
 * the name verdict step. It never writes on its own: every write is a save
 * the app sends after a reviewer's action, and is validated in full first.
 */
export class ReviewService {
  /** Name verdict progress needs an engine run; cached per labels and verdicts. */
  private readonly namesCache = new Map<string, { readonly key: string; readonly list: NameReviewList }>();

  constructor(
    private readonly store: FixtureStore,
    private readonly items: readonly ReviewItem[],
  ) {}

  async overview(): Promise<ReviewOverview> {
    const summaries = await this.store.list();
    const pages = await Promise.all(
      summaries
        .filter((summary) => summary.status !== null)
        .map(async (summary): Promise<ReviewPageSummary> => {
          const { dir, fixture } = await this.store.fixtureOf(summary.slug);
          const [stored, review, verdicts] = await Promise.all([
            readLabels(dir),
            readPageReview(dir),
            readNameVerdicts(dir),
          ]);
          if (!stored) throw new AtlasError('labels_invalid', `${summary.slug} lost its labels.json`);
          const progress = pageProgress(this.pageItems(summary.slug), stored.labels, review);
          return {
            slug: summary.slug,
            split: summary.split,
            status: stored.labels.status,
            started: review !== null,
            ...progress,
            names:
              stored.labels.status === 'reviewed'
                ? namesProgress(this.nameList(summary.slug, fixture.snapshot, stored, verdicts))
                : null,
          };
        }),
    );
    return { pages };
  }

  /**
   * The page as the review sees it. A page never reviewed gets a fresh
   * review from its current labels, returned but not written.
   * @throws AtlasError `review_invalid` when the page has no labels to review
   */
  async open(slug: string): Promise<ReviewPageData> {
    const { dir, fixture } = await this.store.fixtureOf(slug);
    const [stored, review, verdicts] = await Promise.all([
      readLabels(dir),
      readPageReview(dir),
      readNameVerdicts(dir),
    ]);
    if (!stored) {
      throw new AtlasError('review_invalid', `${slug} has no labels to review; label it in the editor first`);
    }
    const items = this.pageItems(slug);
    const withSelector = items.filter((item) => item.selector !== undefined);
    const dom = withSelector.length > 0 ? snapshotDom(fixture.snapshot) : null;
    const itemNodes = Object.fromEntries(
      withSelector.map((item) => [item.id, dom?.select(item.selector ?? '') ?? []]),
    );
    const current = review ?? freshReview(stored.labels, stored.sha256);
    // The draft's instances stay drawable after the reviewer deletes or splits their component.
    const draftNodes = current.draft.components.flatMap((component) => component.instances);
    return {
      page: await this.store.page(slug, [...Object.values(itemNodes).flat(), ...draftNodes]),
      items,
      itemNodes,
      review: current,
      started: review !== null,
      verdicts,
    };
  }

  /**
   * Validates the labels, the review and the verdicts together, then writes
   * the files that changed. Refused, writing nothing: labels the schema or
   * `check-labels` rejects (only problems the draft did not already have), a
   * review whose draft is not the one it started from, and new verdicts
   * before the labels are reviewed.
   */
  async save(slug: string, body: unknown): Promise<ReviewSaveResult> {
    const { labels, review, verdicts } = parseBody(reviewSaveBodySchema, body);
    const { dir, fixture } = await this.store.fixtureOf(slug);
    const [stored, storedReview, storedVerdicts] = await Promise.all([
      readLabels(dir),
      readPageReview(dir),
      readNameVerdicts(dir),
    ]);
    if (!stored) throw new AtlasError('review_invalid', `${slug} has no labels to review`);

    assertSameDraft(storedReview ?? freshReview(stored.labels, stored.sha256), review);
    const problems = newProblems(fixture.snapshot, review.draft, labels);
    if (problems.length > 0) {
      throw new AtlasError('label_rejected', problems.map((problem) => problem.message).join('; '));
    }
    const verdictsChanged = verdictsText(verdicts) !== verdictsText(storedVerdicts);
    if (verdictsChanged && labels.status !== 'reviewed') {
      throw new AtlasError(
        'review_out_of_order',
        "name verdicts are given after the page's labels are reviewed",
      );
    }

    const written: ('labels' | 'review' | 'verdicts')[] = [];
    if (serialiseLabels(labels) !== serialiseLabels(stored.labels)) {
      await writeLabels(dir, labels);
      written.push('labels');
    }
    if (storedReview === null || formatJson(review) !== formatJson(storedReview)) {
      await writePageReview(dir, review);
      written.push('review');
    }
    if (verdictsChanged) {
      await writeNameVerdicts(dir, verdicts);
      written.push('verdicts');
    }
    return { written };
  }

  /**
   * `pnpm atlas add-component` for the review: the same rules (`addToLabels`
   * refuses anything `check-labels` would flag), applied to the labels the app
   * holds, unsaved edits included. Writes nothing; the app keeps the result
   * as an undoable edit and saves it like any other.
   */
  async addComponent(slug: string, body: unknown): Promise<AddComponentResult> {
    const request = parseBody(addComponentBodySchema, body);
    const { fixture } = await this.store.fixtureOf(slug);
    const { source } = request;
    const nodes =
      source.kind === 'nodes' ? source.nodes : snapshotDom(fixture.snapshot).select(source.selector);
    const result = addToLabels(fixture.snapshot, request.labels, {
      target: request.target,
      nodes,
      source: source.kind === 'nodes' ? `nodes ${source.nodes.join(', ')}` : source.selector,
      notes: request.notes,
      unlabelledOnly: false,
      origin: 'review',
    });
    return { ...result, boxes: await this.store.boxes(slug, result.added) };
  }

  /**
   * The name verdict step: the engine's unmatched High components. Engine
   * output, so refused while the stored labels are a draft.
   * @throws AtlasError `review_out_of_order` before the labels are reviewed
   */
  async names(slug: string): Promise<NamesData> {
    const { dir, fixture } = await this.store.fixtureOf(slug);
    const [stored, verdicts] = await Promise.all([readLabels(dir), readNameVerdicts(dir)]);
    if (!stored) throw new AtlasError('review_invalid', `${slug} has no labels to review`);
    const list = this.nameList(slug, fixture.snapshot, stored, verdicts);
    const nodes = list.components.flatMap((component) => component.instances);
    return { ...list, boxes: await this.store.boxes(slug, nodes) };
  }

  private nameList(
    slug: string,
    snapshot: Parameters<typeof highNamesToReview>[0],
    stored: { readonly labels: PageLabels; readonly sha256: string },
    verdicts: readonly NameVerdict[],
  ): NameReviewList {
    const key = `${stored.sha256}:${verdictsText(verdicts)}`;
    const cached = this.namesCache.get(slug);
    if (cached?.key === key) return cached.list;
    const list = highNamesToReview(snapshot, stored.labels, verdicts);
    this.namesCache.set(slug, { key, list });
    return list;
  }

  private pageItems(slug: string): ReviewItem[] {
    return this.items.filter((item) => item.page === slug);
  }
}

/** A review that has not started: the current labels are its draft. */
export const freshReview = (labels: PageLabels, sha256: string): PageReview => ({
  reviewVersion: PAGE_REVIEW_VERSION,
  draft: labels,
  draftSha256: sha256,
  items: {},
  checked: [],
});

/** The draft a review started from is frozen: a save may change everything else. */
function assertSameDraft(expected: PageReview, review: PageReview): void {
  if (
    expected.draftSha256 !== review.draftSha256 ||
    formatJson(expected.draft) !== formatJson(review.draft)
  ) {
    throw new AtlasError(
      'review_invalid',
      'the review is not based on the draft on disk (it changed since the page was opened); reload the page',
    );
  }
}

const verdictsText = (verdicts: readonly NameVerdict[]): string =>
  formatJson([...verdicts].sort((a, b) => (a.component.id < b.component.id ? -1 : 1)));

const namesProgress = (list: NameReviewList): Progress => ({
  done: list.components.filter((c) => c.resolution === 'accepted' || c.resolution === 'rejected').length,
  total: list.components.length,
});
