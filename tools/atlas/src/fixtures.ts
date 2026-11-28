import { snapshotSchema, type Snapshot } from '@component-atlas/schema';
import fs from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { AtlasError } from './errors';

export const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');
/** The frozen corpus `pnpm capture` writes. */
export const DEFAULT_PAGES_DIR = path.join(REPO_ROOT, 'fixtures/pages');
/**
 * Snapshot file inside a fixture directory. tools/capture owns the layout
 * (`FILES.snapshot`); it is repeated here rather than imported because the
 * capture package pulls in Playwright and DOM types this CLI has no use for.
 */
export const SNAPSHOT_FILE = 'snapshot.json.gz';

export interface Fixture {
  /** The directory name, e.g. `shop-allbirds`. */
  readonly slug: string;
  readonly dir: string;
  readonly snapshot: Snapshot;
}

/** Reads and validates `<dir>/snapshot.json.gz`. */
export async function loadFixture(dir: string): Promise<Fixture> {
  const file = path.join(dir, SNAPSHOT_FILE);
  let raw: unknown;
  try {
    raw = JSON.parse(gunzipSync(await fs.readFile(file)).toString('utf8'));
  } catch (error) {
    throw new AtlasError('fixture_unreadable', `Cannot read ${path.relative(process.cwd(), file)}`, {
      cause: error,
    });
  }
  const parsed = snapshotSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AtlasError('fixture_unreadable', `${file} is not a valid v1 snapshot: ${parsed.error.message}`);
  }
  return { slug: path.basename(dir), dir, snapshot: parsed.data };
}

/** Fixture directories under `pagesDir` that hold a snapshot, sorted by name. */
export async function listFixtureDirs(pagesDir: string): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(pagesDir, { withFileTypes: true });
  } catch (error) {
    throw new AtlasError('fixture_unreadable', `Cannot list ${pagesDir}`, { cause: error });
  }
  const dirs = entries.filter((entry) => entry.isDirectory()).map((entry) => path.join(pagesDir, entry.name));
  const withSnapshot = await Promise.all(
    dirs.map(async (dir) => ((await exists(path.join(dir, SNAPSHOT_FILE))) ? dir : null)),
  );
  return withSnapshot.filter((dir): dir is string => dir !== null).sort();
}

const exists = (file: string): Promise<boolean> =>
  fs.access(file).then(
    () => true,
    () => false,
  );
