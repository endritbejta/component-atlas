import {
  AtlasError,
  emptyLabels,
  listFixtureDirs,
  loadFixture,
  parseLabels,
  readEvalCorpus,
  readLabels,
  writeLabels,
  type Fixture,
} from '@component-atlas/atlas';
import type { EvalCorpus } from '@component-atlas/schema';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { AtomOverlay, NodeBox, PageData, PageSummary, SaveResult } from '../shared/protocol';
import { atomOverlay, boxDescriber, buildPageData, type BoxDescriber } from './page-data';

/** Screenshot file and the part of `meta.json` the tool needs; tools/capture owns the layout. */
const SCREENSHOT_FILE = 'screenshot.jpg';
const META_FILE = 'meta.json';
const metaSchema = z.object({ screenshot: z.object({ width: z.number(), height: z.number() }) });

export class NotFoundError extends Error {
  override readonly name = 'NotFoundError';
}

/**
 * The fixture corpus as the labelling tool sees it. Pages are addressed by
 * slug only, and a slug must name a fixture directory found by listing, so
 * no request can reach a path outside `pagesDir`.
 */
export class FixtureStore {
  /** Snapshots are frozen: each is parsed once per server. */
  private readonly fixtures = new Map<string, Promise<Fixture>>();
  private readonly describers = new Map<string, BoxDescriber>();

  constructor(
    private readonly pagesDir: string,
    private readonly corpus: EvalCorpus,
  ) {}

  static async open(pagesDir: string, corpusFile?: string): Promise<FixtureStore> {
    return new FixtureStore(pagesDir, await readEvalCorpus(corpusFile));
  }

  async list(): Promise<PageSummary[]> {
    const dirs = await listFixtureDirs(this.pagesDir);
    const pages = await Promise.all(
      dirs.map(async (dir): Promise<PageSummary> => {
        const slug = path.basename(dir);
        const [fixture, stored] = await Promise.all([this.fixture(slug), readLabels(dir)]);
        const entry = this.entry(slug);
        return {
          slug,
          url: fixture.snapshot.meta.url,
          split: entry?.split ?? null,
          category: entry?.category ?? null,
          status: stored?.labels.status ?? null,
          components: stored?.labels.components.length ?? 0,
        };
      }),
    );
    // Pages of the eval corpus first, in manifest order: they are the ones to label.
    const order = (page: PageSummary) => {
      const index = this.corpus.pages.findIndex((p) => p.slug === page.slug);
      return index === -1 ? Infinity : index;
    };
    return pages.sort((a, b) => order(a) - order(b) || (a.slug < b.slug ? -1 : 1));
  }

  /** @param extraNodes nodes to draw as boxes beyond the candidates and the labelled nodes */
  async page(slug: string, extraNodes: readonly number[] = []): Promise<PageData> {
    const dir = await this.dir(slug);
    const [fixture, stored, meta] = await Promise.all([this.fixture(slug), readLabels(dir), readMeta(dir)]);
    return buildPageData({
      slug,
      snapshot: fixture.snapshot,
      screenshot: meta.screenshot,
      corpusEntry: this.entry(slug),
      labels: stored?.labels ?? (await emptyLabels(dir, fixture.snapshot)),
      saved: stored !== null,
      extraNodes,
      describe: this.describer(slug, fixture),
    });
  }

  /**
   * The engine's atoms: engine output, so shown only once the page's labels
   * are reviewed, like the name verdict step (labels are made from the page alone).
   * @throws AtlasError `review_out_of_order` while the labels are a draft
   */
  async atoms(slug: string): Promise<AtomOverlay> {
    const dir = await this.dir(slug);
    const stored = await readLabels(dir);
    if (stored?.labels.status !== 'reviewed') {
      throw new AtlasError(
        'review_out_of_order',
        "the engine's atoms are shown only after the page's labels are reviewed",
      );
    }
    return atomOverlay((await this.fixture(slug)).snapshot);
  }

  /** A page's directory and frozen snapshot, for the review service. */
  async fixtureOf(slug: string): Promise<{ readonly dir: string; readonly fixture: Fixture }> {
    const dir = await this.dir(slug);
    return { dir, fixture: await this.fixture(slug) };
  }

  /** Box descriptions of a page's nodes; built once per snapshot. */
  async boxes(slug: string, nodes: Iterable<number>): Promise<NodeBox[]> {
    const { fixture } = await this.fixtureOf(slug);
    return this.describer(slug, fixture)(nodes);
  }

  get evalCorpus(): EvalCorpus {
    return this.corpus;
  }

  /** @throws AtlasError `labels_invalid` when the body is not valid labels for this snapshot */
  async saveLabels(slug: string, body: unknown): Promise<SaveResult> {
    const dir = await this.dir(slug);
    // writeLabels also checks the labels were made on this page's snapshot.
    return { sha256: await writeLabels(dir, parseLabels(body, `labels for ${slug}`)) };
  }

  async screenshotPath(slug: string): Promise<string> {
    return path.join(await this.dir(slug), SCREENSHOT_FILE);
  }

  private describer(slug: string, fixture: Fixture): BoxDescriber {
    let describe = this.describers.get(slug);
    if (!describe) {
      describe = boxDescriber(fixture.snapshot);
      this.describers.set(slug, describe);
    }
    return describe;
  }

  private entry(slug: string) {
    return this.corpus.pages.find((page) => page.slug === slug);
  }

  private async dir(slug: string): Promise<string> {
    const dirs = await listFixtureDirs(this.pagesDir);
    const dir = dirs.find((candidate) => path.basename(candidate) === slug);
    if (!dir) throw new NotFoundError(`No fixture page ${slug}`);
    return dir;
  }

  private fixture(slug: string): Promise<Fixture> {
    let fixture = this.fixtures.get(slug);
    if (!fixture) {
      fixture = loadFixture(path.join(this.pagesDir, slug));
      this.fixtures.set(slug, fixture);
      // A failed load is not cached, so fixing the file and reloading the page works.
      fixture.catch(() => this.fixtures.delete(slug));
    }
    return fixture;
  }
}

async function readMeta(dir: string): Promise<z.infer<typeof metaSchema>> {
  const file = path.join(dir, META_FILE);
  try {
    return metaSchema.parse(JSON.parse(await fs.readFile(file, 'utf8')));
  } catch (error) {
    throw new AtlasError('fixture_unreadable', `Cannot read the screenshot size from ${file}`, {
      cause: error,
    });
  }
}
