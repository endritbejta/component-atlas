import path from 'node:path';
import { parseArgs } from 'node:util';
import type { Viewport } from './capture-page';
import { DEFAULT_ARCHIVE_DIR, DEFAULT_OUT_DIR, DEFAULT_VIEWPORT } from './config';
import { SLUG_PATTERN } from './corpus';
import { CaptureError } from './errors';

export const USAGE = `Usage:
  pnpm capture <url> --slug <name> [--viewport 1440x900] [--deep] [--archive] [--out <dir>]
  pnpm capture --list fixtures/corpus.txt [--only <slug,...>] [--viewport 1440x900] [--archive] [--out <dir>]

--archive records the page's network traffic into <out>/<slug>.har.zip (default fixtures/archives)
instead of capturing a snapshot, so tests can replay the page offline.`;

/** What a capture writes: a snapshot fixture, or an archive of the page's network traffic. */
export type CaptureOutput = 'fixture' | 'archive';

export type Command =
  | {
      kind: 'single';
      url: string;
      slug: string;
      viewport: Viewport;
      deep: boolean;
      output: CaptureOutput;
      outDir: string;
    }
  | {
      kind: 'list';
      listPath: string;
      only: ReadonlySet<string> | null;
      viewport: Viewport;
      output: CaptureOutput;
      outDir: string;
    };

export function parseViewport(value: string): Viewport {
  const match = /^(\d{3,5})x(\d{3,5})$/.exec(value);
  if (!match?.[1] || !match[2]) {
    throw new CaptureError('bad_args', `--viewport "${value}" is not WIDTHxHEIGHT`);
  }
  return { width: Number(match[1]), height: Number(match[2]) };
}

/** Parses `pnpm capture` arguments. Relative paths resolve against `cwd`. */
export function parseCommand(argv: string[], cwd: string): Command {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        slug: { type: 'string' },
        viewport: { type: 'string' },
        deep: { type: 'boolean', default: false },
        list: { type: 'string' },
        only: { type: 'string' },
        out: { type: 'string' },
        archive: { type: 'boolean', default: false },
      },
    });
  } catch (error) {
    throw new CaptureError('bad_args', error instanceof Error ? error.message : String(error));
  }
  const { values, positionals } = parsed;
  const viewport = values.viewport ? parseViewport(values.viewport) : { ...DEFAULT_VIEWPORT };
  const output: CaptureOutput = values.archive ? 'archive' : 'fixture';
  const outDir = values.out
    ? path.resolve(cwd, values.out)
    : output === 'archive'
      ? DEFAULT_ARCHIVE_DIR
      : DEFAULT_OUT_DIR;

  if (values.list !== undefined) {
    if (positionals.length > 0 || values.slug !== undefined || values.deep) {
      throw new CaptureError(
        'bad_args',
        '--list takes no URL, --slug or --deep: the corpus file sets them per page',
      );
    }
    const only = values.only ? new Set(values.only.split(',').filter(Boolean)) : null;
    return { kind: 'list', listPath: path.resolve(cwd, values.list), only, viewport, output, outDir };
  }

  const [url, ...extra] = positionals;
  if (!url || extra.length > 0) throw new CaptureError('bad_args', 'expected exactly one URL');
  if (!URL.canParse(url)) throw new CaptureError('bad_args', `"${url}" is not a URL`);
  if (!values.slug || !SLUG_PATTERN.test(values.slug)) {
    throw new CaptureError('bad_args', '--slug is required and must be kebab-case');
  }
  if (values.only !== undefined) throw new CaptureError('bad_args', '--only works with --list');
  return { kind: 'single', url, slug: values.slug, viewport, deep: values.deep, output, outDir };
}
