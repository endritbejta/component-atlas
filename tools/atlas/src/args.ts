import path from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_SETTINGS, type EngineSettings } from '@component-atlas/engine';
import { EVAL_SPLITS, type EvalSplit } from '@component-atlas/schema';
import { DEFAULT_PAGES_DIR } from './fixtures';
import { parseAddComponent, type AddComponentCommand } from './add-component-args';
import { AtlasError } from './errors';

export const USAGE = `Usage:
  pnpm atlas report <fixture-dir> [--top 30]      atoms of one page
  pnpm atlas report --all [--pages <dir>] [--repeat 5]   one line per page, median engine time
  pnpm atlas classes <fixture-dir> | --all [--pages <dir>] [--top 40]   how class names are normalised
  pnpm atlas eval [--page <slug> | --split tuning|held-out|fresh-held-out] [--set <setting>=<value>]... [--update-baseline]
                                                  detection metrics against labels; exits 1 on regression
  pnpm atlas schema [--write]   checks (or rewrites) the export's published JSON Schema; exits 1 when it drifted
  pnpm atlas review-items [--write]   checks fixtures/review-items.json against the pages and that the review
                                                  guide lists it (--write re-renders the list); exits 1 on a problem
  pnpm atlas select <fixture-dir> <css-selector>   snapshot nodes a selector matches, for writing labels
  pnpm atlas check-labels [--page <slug>] [--against <git-ref>]
                                                  checks every labels.json against its snapshot, and with --against
                                                  that it only adds to the labels at that ref; exits 1 on a problem
  pnpm atlas add-component <fixture-dir> (<css-selector> | --nodes <id,id,...>)
      (--id <kebab-id> --name <Name> --category <category> [--synonym <Name>]... | --extend <id>)
      [--notes <text>] [--unlabelled-only]
                                                  adds a component (or instances to one) to labels.json, refusing
                                                  anything check-labels would flag`;

/** Fixtures to read: one directory, or every fixture under a pages directory. */
export type FixtureSelection = { kind: 'one'; dir: string } | { kind: 'all'; pagesDir: string };

export type Command =
  | { kind: 'report'; target: { kind: 'one'; dir: string }; top: number }
  | { kind: 'summary'; target: { kind: 'all'; pagesDir: string }; repeat: number }
  | { kind: 'classes'; target: FixtureSelection; top: number }
  | {
      kind: 'eval';
      page: string | undefined;
      split: EvalSplit | undefined;
      /** Engine settings overrides (`--set minConfidence=0.78`), for sweeps; empty for the default engine. */
      settings: Partial<EngineSettings>;
      updateBaseline: boolean;
    }
  | { kind: 'schema'; write: boolean }
  | { kind: 'review-items'; write: boolean }
  | { kind: 'select'; dir: string; selector: string }
  | { kind: 'check-labels'; page: string | undefined; against: string | undefined }
  | AddComponentCommand;

const DEFAULT_TOP = { report: 30, classes: 40 } as const;
const DEFAULT_REPEAT = 5;

/** Parses `pnpm atlas` arguments. Relative paths resolve against `cwd`. */
export function parseCommand(argv: readonly string[], cwd: string): Command {
  // Its own flags (`--name`, `--id`…) mean nothing to the other verbs, so it parses apart.
  if (argv[0] === 'add-component') return parseAddComponent(argv.slice(1), cwd);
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
        split: { type: 'string' },
        'update-baseline': { type: 'boolean', default: false },
        set: { type: 'string', multiple: true },
        write: { type: 'boolean', default: false },
        against: { type: 'string' },
      },
    });
  } catch (error) {
    throw new AtlasError('bad_args', error instanceof Error ? error.message : String(error));
  }
  const { values, positionals } = parsed;
  if (positionals[0] === 'select') return parseSelect(positionals.slice(1), values, cwd);
  const [verb, dir, ...extra] = positionals;
  if (extra.length > 0) throw new AtlasError('bad_args', `unexpected arguments: ${extra.join(' ')}`);
  if (verb === 'schema' || verb === 'review-items') {
    const stray =
      values.all ||
      values['update-baseline'] ||
      [values.pages, values.top, values.repeat, values.page, values.set, values.against].some(
        (value) => value !== undefined,
      );
    if (dir !== undefined || stray) throw new AtlasError('bad_args', `${verb} takes only --write`);
    return { kind: verb, write: values.write };
  }
  if (values.write) throw new AtlasError('bad_args', '--write works with schema and review-items');
  if (verb === 'check-labels') {
    const stray = [
      dir,
      values.all ? '--all' : undefined,
      values.pages,
      values.top,
      values.repeat,
      values.set,
    ].some((value) => value !== undefined);
    if (stray || values['update-baseline'])
      throw new AtlasError('bad_args', 'check-labels takes only --page <slug> and --against <git-ref>');
    return { kind: 'check-labels', page: values.page, against: values.against };
  }
  if (values.against !== undefined) throw new AtlasError('bad_args', '--against works with check-labels');
  if (verb === 'eval') {
    // The eval corpus manifest names the pages; directories and report flags do not apply.
    const stray = [dir, values.all ? '--all' : undefined, values.pages, values.top, values.repeat].some(
      (value) => value !== undefined,
    );
    if (stray)
      throw new AtlasError(
        'bad_args',
        'eval takes only --page <slug>, --split <split>, --set <setting>=<value> and --update-baseline',
      );
    if (values.page !== undefined && values.split !== undefined)
      throw new AtlasError('bad_args', 'give either --page or --split');
    const settings = settingOverrides(values.set ?? []);
    // The baseline records the default engine; a sweep's scores would mislead the regression rule.
    if (values['update-baseline'] && Object.keys(settings).length > 0)
      throw new AtlasError('bad_args', '--update-baseline records the default settings: drop --set');
    return {
      kind: 'eval',
      page: values.page,
      split: values.split === undefined ? undefined : evalSplit(values.split),
      settings,
      updateBaseline: values['update-baseline'],
    };
  }
  if (
    values.page !== undefined ||
    values.split !== undefined ||
    values.set !== undefined ||
    values['update-baseline']
  ) {
    throw new AtlasError('bad_args', '--page, --split, --set and --update-baseline work with eval');
  }
  if (verb !== 'report' && verb !== 'classes')
    throw new AtlasError(
      'bad_args',
      'expected `report`, `classes`, `eval`, `schema`, `select`, `check-labels` or `add-component`',
    );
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

/** A selector may hold spaces, so `select` takes exactly two positionals and no flags. */
function parseSelect(positionals: readonly string[], values: Record<string, unknown>, cwd: string): Command {
  const flagged = Object.values(values).some((value) => value !== undefined && value !== false);
  const [dir, selector, ...extra] = positionals;
  if (dir === undefined || selector === undefined || extra.length > 0 || flagged) {
    throw new AtlasError('bad_args', 'select takes a fixture directory and one quoted CSS selector');
  }
  return { kind: 'select', dir: path.resolve(cwd, dir), selector };
}

const isSettingName = (name: string): name is keyof EngineSettings => Object.hasOwn(DEFAULT_SETTINGS, name);

/**
 * `name=value` pairs as engine settings overrides. Names and numbers are
 * checked here; whether a value is in range is the engine's call
 * (`resolveSettings`), so the two can never disagree.
 */
function settingOverrides(pairs: readonly string[]): Partial<EngineSettings> {
  const overrides: Partial<Record<keyof EngineSettings, number>> = {};
  for (const pair of pairs) {
    const [name = '', raw, ...rest] = pair.split('=');
    if (raw === undefined || rest.length > 0 || raw.trim() === '')
      throw new AtlasError('bad_args', `--set takes <setting>=<value>, got "${pair}"`);
    if (!isSettingName(name))
      throw new AtlasError('bad_args', `--set: no engine setting "${name}" (see EngineSettings)`);
    if (name in overrides) throw new AtlasError('bad_args', `--set: ${name} is set twice`);
    const value = Number(raw);
    if (!Number.isFinite(value))
      throw new AtlasError('bad_args', `--set: ${name} must be a number, got "${raw}"`);
    overrides[name] = value;
  }
  return overrides;
}

const isEvalSplit = (value: string): value is EvalSplit => (EVAL_SPLITS as readonly string[]).includes(value);

/** Tuning runs pass `--split tuning`, so held-out scores are only seen when asked for. */
function evalSplit(value: string): EvalSplit {
  if (!isEvalSplit(value)) throw new AtlasError('bad_args', `--split must be ${EVAL_SPLITS.join(' or ')}`);
  return value;
}

function positiveInt(flag: string, value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new AtlasError('bad_args', `${flag} must be a positive integer`);
  return n;
}
