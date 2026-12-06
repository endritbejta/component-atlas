import type { PageLabels } from '@component-atlas/schema';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { AtlasError } from './errors';
import { REPO_ROOT } from './fixtures';
import { LABELS_FILE, parseLabels } from './labels';

const run = promisify(execFile);

/**
 * Reads labels as committed at a git ref, so a working tree can be compared
 * with `main` without a second checkout. The snapshot hash is not re-checked:
 * the base is compared field by field, and a changed snapshot shows up there.
 */
export interface BaseLabels {
  /** The page's labels at the ref; null when the file did not exist there (a new page). */
  read(fixtureDir: string): Promise<PageLabels | null>;
}

/**
 * @throws AtlasError `base_unreadable` when `ref` names no commit or git cannot run;
 *   `bad_args` when it looks like an option
 */
export async function baseLabelsAt(ref: string): Promise<BaseLabels> {
  // Resolve once, so a typo fails before 24 pages each report "missing".
  // A leading dash would reach git as an option rather than a revision.
  if (ref.startsWith('-')) throw new AtlasError('bad_args', `--against takes a git ref, got "${ref}"`);
  let commit: string;
  try {
    commit = (await git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], ref)).trim();
  } catch {
    throw new AtlasError('base_unreadable', `${ref} names no commit in this repository`);
  }
  return {
    async read(fixtureDir) {
      const file = path.relative(REPO_ROOT, path.join(fixtureDir, LABELS_FILE)).split(path.sep).join('/');
      const listed = await git(['ls-tree', '--name-only', commit, '--', file], ref);
      if (listed.trim() === '') return null;
      const text = await git(['show', `${commit}:${file}`], ref);
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch (error) {
        throw new AtlasError('base_unreadable', `${file} at ${ref} is not valid JSON`, { cause: error });
      }
      return parseLabels(json, `${file} at ${ref}`);
    },
  };
}

async function git(args: readonly string[], ref: string): Promise<string> {
  try {
    const { stdout } = await run('git', [...args], { cwd: REPO_ROOT, maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  } catch (error) {
    throw new AtlasError('base_unreadable', `Cannot read labels at ${ref} (git ${args[0] ?? ''})`, {
      cause: error,
    });
  }
}
