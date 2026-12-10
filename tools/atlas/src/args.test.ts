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

  it('checks or re-renders the review items', () => {
    expect(parseCommand(['review-items'], '/repo')).toEqual({ kind: 'review-items', write: false });
    expect(parseCommand(['review-items', '--write'], '/repo')).toEqual({ kind: 'review-items', write: true });
    expect(() => parseCommand(['review-items', '--page', 'x'], '/repo')).toThrow(
      /review-items takes only --write/,
    );
  });

  it('reads an eval over one split, and refuses a split with a page or an unknown split', () => {
    expect(parseCommand(['eval', '--split', 'held-out'], cwd)).toEqual({
      kind: 'eval',
      page: undefined,
      split: 'held-out',
      settings: {},
      updateBaseline: false,
    });
    expect(() => parseCommand(['eval', '--split', 'tuning', '--page', 'news-hn'], cwd)).toThrow(
      /either --page or --split/,
    );
    expect(() => parseCommand(['eval', '--split', 'test'], cwd)).toThrow(AtlasError);
    expect(() => parseCommand(['report', '--all', '--split', 'tuning'], cwd)).toThrow(/work with eval/);
  });

  it('reads engine setting overrides for an eval sweep', () => {
    const command = parseCommand(
      ['eval', '--split', 'tuning', '--set', 'minConfidence=0.6', '--set', 'mergeThreshold=0.8'],
      cwd,
    );
    expect(command).toMatchObject({ kind: 'eval', settings: { minConfidence: 0.6, mergeThreshold: 0.8 } });
  });

  it.each([
    [['eval', '--set', 'minConfidence'], /<setting>=<value>/],
    [['eval', '--set', 'minConfidence='], /<setting>=<value>/],
    [['eval', '--set', 'noSuchSetting=1'], /no engine setting "noSuchSetting"/],
    [['eval', '--set', 'toString=1'], /no engine setting "toString"/],
    [['eval', '--set', 'minConfidence=high'], /must be a number/],
    [['eval', '--set', 'minConfidence=0.5', '--set', 'minConfidence=0.6'], /set twice/],
    [['eval', '--set', 'minConfidence=0.6', '--update-baseline'], /records the default settings/],
    [['report', '--all', '--set', 'minConfidence=0.6'], /work with eval/],
    [['check-labels', '--set', 'minConfidence=0.6'], /check-labels takes only/],
  ])('refuses %j', (argv, message) => {
    expect(() => parseCommand(argv, cwd)).toThrow(message);
  });

  it('reads a selector query, keeping a selector with spaces whole', () => {
    expect(parseCommand(['select', 'fixtures/pages/news-hn', 'tr.athing > td a'], cwd)).toEqual({
      kind: 'select',
      dir: path.resolve(cwd, 'fixtures/pages/news-hn'),
      selector: 'tr.athing > td a',
    });
    expect(() => parseCommand(['select', 'x'], cwd)).toThrow(/one quoted CSS selector/);
    expect(() => parseCommand(['select', 'x', 'a', '--all'], cwd)).toThrow(/one quoted CSS selector/);
  });

  it('checks every labels file or one page, optionally against a git ref', () => {
    expect(parseCommand(['check-labels'], cwd)).toEqual({
      kind: 'check-labels',
      page: undefined,
      against: undefined,
    });
    expect(parseCommand(['check-labels', '--page', 'news-hn', '--against', 'main'], cwd)).toEqual({
      kind: 'check-labels',
      page: 'news-hn',
      against: 'main',
    });
    expect(() => parseCommand(['eval', '--against', 'main'], cwd)).toThrow(
      /--against works with check-labels/,
    );
    expect(() => parseCommand(['schema', '--against', 'main'], cwd)).toThrow(/schema takes only/);
    expect(() => parseCommand(['check-labels', '--all'], cwd)).toThrow(/check-labels takes only/);
    expect(() => parseCommand(['check-labels', 'x'], cwd)).toThrow(/check-labels takes only/);
  });

  it('adds a new component from a selector', () => {
    expect(
      parseCommand(
        [
          'add-component',
          'fixtures/pages/news-hn',
          'tr.athing td a',
          '--id',
          'story-link',
          '--name',
          'StoryLink',
          '--category',
          'navigation',
          '--synonym',
          'TitleLink',
          '--unlabelled-only',
        ],
        cwd,
      ),
    ).toEqual({
      kind: 'add-component',
      dir: path.resolve(cwd, 'fixtures/pages/news-hn'),
      source: { kind: 'selector', selector: 'tr.athing td a' },
      target: {
        kind: 'new',
        id: 'story-link',
        name: 'StoryLink',
        synonyms: ['TitleLink'],
        category: 'navigation',
      },
      notes: undefined,
      unlabelledOnly: true,
    });
  });

  it('extends a component from pinned node ids', () => {
    expect(
      parseCommand(['add-component', 'x', '--nodes', '12, 40', '--extend', 'button', '--notes', 'why'], cwd),
    ).toEqual({
      kind: 'add-component',
      dir: path.resolve(cwd, 'x'),
      source: { kind: 'nodes', nodes: [12, 40] },
      target: { kind: 'extend', id: 'button' },
      notes: 'why',
      unlabelledOnly: false,
    });
  });

  it.each([
    [['add-component', 'x'], /either a selector or --nodes/],
    [['add-component', 'x', 'a', '--nodes', '1', '--extend', 'b'], /either a selector or --nodes/],
    [['add-component', 'x', '--nodes', '1,,2', '--extend', 'b'], /comma-separated node ids/],
    [['add-component', 'x', '--nodes=-1', '--extend', 'b'], /comma-separated node ids/],
    [['add-component', 'x', 'a', '--extend', 'b', '--name', 'B'], /--extend takes no/],
    [['add-component', 'x', 'a', '--id', 'b', '--name', 'B'], /needs --id, --name and --category/],
    [
      ['add-component', 'x', 'a', '--id', 'b', '--name', 'B', '--category', 'widget'],
      /--category must be one of/,
    ],
    [['add-component', 'x', 'a', 'b', '--extend', 'c'], /at most one quoted selector/],
  ])('refuses add-component %j', (argv, message) => {
    expect(() => parseCommand(argv, cwd)).toThrow(message);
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
