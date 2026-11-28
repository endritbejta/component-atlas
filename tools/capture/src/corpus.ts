import { CaptureError } from './errors';

/**
 * fixtures/corpus.txt: the pages of the benchmark corpus, one per line,
 *
 *   slug  category  stack  captured  url  [deep]
 *
 * separated by whitespace. `captured` is the UTC date of the last capture
 * (YYYY-MM-DD), or `-` before the first one; `pnpm capture --list` updates it.
 * Lines starting with # are comments and are kept as they are.
 */

export const CATEGORIES = ['ecommerce', 'saas', 'docs', 'news', 'dashboard'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface CorpusEntry {
  slug: string;
  category: Category;
  /** Free-form stack notes: `nextjs,tailwind`. */
  stack: string;
  captured: string | null;
  url: string;
  deep: boolean;
}

type CorpusLine = { kind: 'comment'; text: string } | { kind: 'entry'; entry: CorpusEntry };

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isCategory = (value: string): value is Category => (CATEGORIES as readonly string[]).includes(value);

function parseEntry(line: string, lineNumber: number): CorpusEntry {
  const fail = (problem: string) => new CaptureError('bad_args', `corpus line ${lineNumber}: ${problem}`);
  const [slug, category, stack, captured, url, flag, ...rest] = line.trim().split(/\s+/);
  if (!slug || !category || !stack || !captured || !url) {
    throw fail('expected slug, category, stack, captured, url');
  }
  if (rest.length > 0 || (flag !== undefined && flag !== 'deep')) {
    throw fail(`unexpected "${[flag, ...rest].join(' ')}"`);
  }
  if (!SLUG_PATTERN.test(slug)) throw fail(`slug "${slug}" is not kebab-case`);
  if (!isCategory(category)) throw fail(`category "${category}" is not one of ${CATEGORIES.join(', ')}`);
  if (captured !== '-' && !DATE_PATTERN.test(captured)) {
    throw fail(`captured "${captured}" is not YYYY-MM-DD or -`);
  }
  if (!URL.canParse(url)) throw fail(`"${url}" is not a URL`);
  return { slug, category, stack, captured: captured === '-' ? null : captured, url, deep: flag === 'deep' };
}

export class Corpus {
  private constructor(private readonly lines: CorpusLine[]) {}

  static parse(text: string): Corpus {
    const lines: CorpusLine[] = [];
    const slugs = new Set<string>();
    text.split('\n').forEach((line, index) => {
      if (line.trim() === '' || line.trimStart().startsWith('#')) {
        lines.push({ kind: 'comment', text: line });
        return;
      }
      const entry = parseEntry(line, index + 1);
      if (slugs.has(entry.slug)) {
        throw new CaptureError('bad_args', `corpus line ${index + 1}: duplicate slug "${entry.slug}"`);
      }
      slugs.add(entry.slug);
      lines.push({ kind: 'entry', entry });
    });
    return new Corpus(lines);
  }

  get entries(): CorpusEntry[] {
    return this.lines.flatMap((line) => (line.kind === 'entry' ? [line.entry] : []));
  }

  /** A copy with `captured` set to `date` for the given slugs. */
  withCaptured(slugs: ReadonlySet<string>, date: string): Corpus {
    return new Corpus(
      this.lines.map((line) =>
        line.kind === 'entry' && slugs.has(line.entry.slug)
          ? { kind: 'entry', entry: { ...line.entry, captured: date } }
          : line,
      ),
    );
  }

  /** Serialises with aligned columns, so diffs of the file stay readable. */
  format(): string {
    const rows = this.entries.map(({ slug, category, stack, captured, url, deep }) => [
      slug,
      category,
      stack,
      captured ?? '-',
      url + (deep ? '  deep' : ''),
    ]);
    const widths = [0, 1, 2, 3].map((column) => Math.max(...rows.map((row) => row[column]?.length ?? 0)));
    let next = 0;
    return this.lines
      .map((line) => {
        if (line.kind === 'comment') return line.text;
        const row = rows[next++] ?? [];
        return row
          .map((cell, column) => cell.padEnd(widths[column] ?? 0))
          .join('  ')
          .trimEnd();
      })
      .join('\n');
  }
}
