import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseCommand } from './args';
import { AtlasError } from './errors';
import { DEFAULT_PAGES_DIR } from './fixtures';

const cwd = '/repo';

describe('parseCommand', () => {
  it('reads a single-page report, resolving the directory against cwd', () => {
    expect(parseCommand(['report', 'fixtures/pages/shop-allbirds'], cwd)).toEqual({
      kind: 'report',
      target: { kind: 'one', dir: path.resolve(cwd, 'fixtures/pages/shop-allbirds') },
      top: 30,
    });
  });

  it('reads a corpus summary with the default pages directory and repeat count', () => {
    expect(parseCommand(['report', '--all'], cwd)).toEqual({
      kind: 'summary',
      target: { kind: 'all', pagesDir: DEFAULT_PAGES_DIR },
      repeat: 5,
    });
  });

  it('reads a class census over a chosen pages directory', () => {
    expect(parseCommand(['classes', '--all', '--pages', 'elsewhere', '--top', '10'], cwd)).toEqual({
      kind: 'classes',
      target: { kind: 'all', pagesDir: path.resolve(cwd, 'elsewhere') },
      top: 10,
    });
  });

  it('checks or rewrites the published JSON Schema', () => {
    expect(parseCommand(['schema'], '/repo')).toEqual({ kind: 'schema', write: false });
    expect(parseCommand(['schema', '--write'], '/repo')).toEqual({ kind: 'schema', write: true });
    expect(() => parseCommand(['schema', '--all'], '/repo')).toThrow(/schema takes only --write/);
    expect(() => parseCommand(['eval', '--write'], '/repo')).toThrow(/--write works with schema/);
  });

  it.each([
    ['no verb', []],
    ['an unknown verb', ['print', 'x']],
    ['both a directory and --all', ['report', 'x', '--all']],
    ['neither a directory nor --all', ['report']],
    ['--top with --all', ['report', '--all', '--top', '5']],
    ['--repeat with one page', ['report', 'x', '--repeat', '3']],
    ['a non-numeric --top', ['report', 'x', '--top', 'many']],
    ['an unknown flag', ['report', 'x', '--json']],
  ])('rejects %s', (_, argv) => {
    expect(() => parseCommand(argv, cwd)).toThrow(AtlasError);
  });
});
