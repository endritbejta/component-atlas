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
import type { AtomOverlay, PageData, PageSummary, SaveResult } from '../shared/protocol';
import { atomOverlay, buildPageData } from './page-data';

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

  async page(slug: string): Promise<PageData> {
    const dir = await this.dir(slug);
    const [fixture, stored, meta] = await Promise.all([this.fixture(slug), readLabels(dir), readMeta(dir)]);
    return buildPageData({
      slug,
      snapshot: fixture.snapshot,
      screenshot: meta.screenshot,
      corpusEntry: this.entry(slug),
      labels: stored?.labels ?? (await emptyLabels(dir, fixture.snapshot)),
      saved: stored !== null,
    });
  }

  async atoms(slug: string): Promise<AtomOverlay> {
    await this.dir(slug);
    return atomOverlay((await this.fixture(slug)).snapshot);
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
