import path from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_PAGES_DIR } from './fixtures';
import { AtlasError } from './errors';

export const USAGE = `Usage:
  pnpm atlas report <fixture-dir> [--top 30]      atoms of one page
  pnpm atlas report --all [--pages <dir>] [--repeat 5]   one line per page, median engine time
  pnpm atlas classes <fixture-dir> | --all [--pages <dir>] [--top 40]   how class names are normalised
  pnpm atlas eval [--page <slug>] [--update-baseline]   detection metrics against labels; exits 1 on regression
  pnpm atlas schema [--write]   checks (or rewrites) the export's published JSON Schema; exits 1 when it drifted`;

/** Fixtures to read: one directory, or every fixture under a pages directory. */
export type FixtureSelection = { kind: 'one'; dir: string } | { kind: 'all'; pagesDir: string };

export type Command =
  | { kind: 'report'; target: { kind: 'one'; dir: string }; top: number }
  | { kind: 'summary'; target: { kind: 'all'; pagesDir: string }; repeat: number }
  | { kind: 'classes'; target: FixtureSelection; top: number }
  | { kind: 'eval'; page: string | undefined; updateBaseline: boolean }
  | { kind: 'schema'; write: boolean };

const DEFAULT_TOP = { report: 30, classes: 40 } as const;
const DEFAULT_REPEAT = 5;

/** Parses `pnpm atlas` arguments. Relative paths resolve against `cwd`. */
export function parseCommand(argv: readonly string[], cwd: string): Command {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        all: { type: 'boolean', default: false },
        pages: { type: 'string' },
        top: { type: 'string' },
        repeat: { type: 'string' },
        page: { type: 'string' },
        'update-baseline': { type: 'boolean', default: false },
        write: { type: 'boolean', default: false },
      },
    });
  } catch (error) {
    throw new AtlasError('bad_args', error instanceof Error ? error.message : String(error));
  }
  const { values, positionals } = parsed;
  const [verb, dir, ...extra] = positionals;
  if (extra.length > 0) throw new AtlasError('bad_args', `unexpected arguments: ${extra.join(' ')}`);
  if (verb === 'schema') {
    const stray =
      values.all ||
      values['update-baseline'] ||
      [values.pages, values.top, values.repeat, values.page].some((value) => value !== undefined);
    if (dir !== undefined || stray) throw new AtlasError('bad_args', 'schema takes only --write');
    return { kind: 'schema', write: values.write };
  }
  if (values.write) throw new AtlasError('bad_args', '--write works with schema');
  if (verb === 'eval') {
    // The eval corpus manifest names the pages; directories and report flags do not apply.
    const stray = [dir, values.all ? '--all' : undefined, values.pages, values.top, values.repeat].some(
      (value) => value !== undefined,
    );
    if (stray) throw new AtlasError('bad_args', 'eval takes only --page <slug> and --update-baseline');
    return { kind: 'eval', page: values.page, updateBaseline: values['update-baseline'] };
  }
  if (values.page !== undefined || values['update-baseline']) {
    throw new AtlasError('bad_args', '--page and --update-baseline work with eval');
  }
  if (verb !== 'report' && verb !== 'classes')
    throw new AtlasError('bad_args', 'expected `report`, `classes`, `eval` or `schema`');
  if (values.all === (dir !== undefined)) {
    throw new AtlasError('bad_args', 'give either a fixture directory or --all');
  }
  if (!values.all && values.pages !== undefined) throw new AtlasError('bad_args', '--pages works with --all');

  const target: FixtureSelection =
    dir === undefined
      ? { kind: 'all', pagesDir: values.pages ? path.resolve(cwd, values.pages) : DEFAULT_PAGES_DIR }
      : { kind: 'one', dir: path.resolve(cwd, dir) };

  if (verb === 'classes') {
    if (values.repeat !== undefined) throw new AtlasError('bad_args', '--repeat works with report --all');
    return { kind: 'classes', target, top: positiveInt('--top', values.top, DEFAULT_TOP.classes) };
  }
  if (target.kind === 'one') {
    if (values.repeat !== undefined) throw new AtlasError('bad_args', '--repeat works with --all');
    return { kind: 'report', target, top: positiveInt('--top', values.top, DEFAULT_TOP.report) };
  }
  if (values.top !== undefined) throw new AtlasError('bad_args', '--top works with a single fixture');
  return { kind: 'summary', target, repeat: positiveInt('--repeat', values.repeat, DEFAULT_REPEAT) };
}

function positiveInt(flag: string, value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new AtlasError('bad_args', `${flag} must be a positive integer`);
  return n;
}
