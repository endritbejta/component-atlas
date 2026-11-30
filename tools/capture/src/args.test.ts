import { describe, expect, it } from 'vitest';
import { parseCommand } from './args';
import { DEFAULT_ARCHIVE_DIR, DEFAULT_OUT_DIR } from './config';

describe('parseCommand', () => {
  it('captures one URL with defaults', () => {
    expect(parseCommand(['https://example.com/', '--slug', 'example'], '/repo')).toEqual({
      kind: 'single',
      url: 'https://example.com/',
      slug: 'example',
      viewport: { width: 1440, height: 900 },
      deep: false,
      output: 'fixture',
      outDir: DEFAULT_OUT_DIR,
    });
  });

  it('records archives into fixtures/archives unless told otherwise', () => {
    expect(parseCommand(['--list', 'fixtures/corpus.txt', '--archive'], '/repo')).toMatchObject({
      kind: 'list',
      output: 'archive',
      outDir: DEFAULT_ARCHIVE_DIR,
    });
    expect(
      parseCommand(['https://a.test/', '--slug', 'a', '--archive', '--out', 'tmp'], '/repo'),
    ).toMatchObject({
      output: 'archive',
      outDir: '/repo/tmp',
    });
  });

  it('takes a viewport, a deep scan and an output directory relative to the working directory', () => {
    const command = parseCommand(
      ['https://example.com/', '--slug', 'ex', '--viewport', '390x844', '--deep', '--out', 'tmp/pages'],
      '/repo',
    );
    expect(command).toMatchObject({
      viewport: { width: 390, height: 844 },
      deep: true,
      outDir: '/repo/tmp/pages',
    });
  });

  it('captures a batch from a list file, optionally narrowed to some slugs', () => {
    expect(parseCommand(['--list', 'fixtures/corpus.txt', '--only', 'a,b'], '/repo')).toMatchObject({
      kind: 'list',
      listPath: '/repo/fixtures/corpus.txt',
      only: new Set(['a', 'b']),
    });
  });

  it.each([
    [['https://example.com/'], /--slug is required/],
    [['https://example.com/', '--slug', 'Bad Slug'], /kebab-case/],
    [['not-a-url', '--slug', 'x'], /not a URL/],
    [['https://a.test/', 'https://b.test/', '--slug', 'x'], /exactly one URL/],
    [['https://a.test/', '--slug', 'x', '--viewport', 'big'], /WIDTHxHEIGHT/],
    [['--list', 'corpus.txt', '--deep'], /the corpus file sets them/],
    [['https://a.test/', '--slug', 'x', '--only', 'a'], /--only works with --list/],
    [['--frobnicate'], /Unknown option/],
  ])('rejects %j', (argv, message) => {
    expect(() => parseCommand(argv, '/repo')).toThrow(message);
  });
});
