import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AVOIDED_PAIRS, CONTRAST_PAIRS, contrastRatio } from './contrast';
import { PALETTE, TOKENS_CSS, tokenDeclarations } from './tokens';

const SRC = path.resolve(import.meta.dirname, '..');
const TOKENS_FILE = path.join(SRC, 'design', 'tokens.ts');

/** The front end's source: what ships. Tests are left out, as their fixtures are page colours, not the design's. */
function sourceFiles(): string[] {
  return fs
    .readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(ts|tsx|css)$/.test(file) && !/\.test\.tsx?$/.test(file))
    .map((file) => path.join(SRC, file));
}

/** Comments may name colours ("white would be 3.7:1"); only code counts. */
const stripComments = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const HEX = /(?<![\w.$&#])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w(:=])/gi;
const COLOUR_FUNCTION = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/gi;
// Only where CSS is written: in TS and JSX the same words are ordinary prose.
const NAMED_COLOUR =
  /(?<![-\w])(?:white|black|red|green|blue|yellow|orange|gray|grey|silver|purple|pink|brown|navy|teal|gold)(?![-\w])/gi;
const holdsCss = (file: string) => file.endsWith('.css') || file.endsWith('-styles.ts');

/** Every colour literal in some code, with its line number; `css` adds the named colours. */
function colourLiteralsIn(source: string, css: boolean): string[] {
  const patterns = css ? [HEX, COLOUR_FUNCTION, NAMED_COLOUR] : [HEX, COLOUR_FUNCTION];
  return stripComments(source)
    .split('\n')
    .flatMap((line, index) =>
      patterns.flatMap((pattern) => [...line.matchAll(pattern)].map((match) => `${index + 1} ${match[0]}`)),
    );
}

const colourLiterals = (file: string) =>
  colourLiteralsIn(fs.readFileSync(file, 'utf8'), holdsCss(file)).map(
    (hit) => `${path.relative(SRC, file)}:${hit}`,
  );

/** The palette the panel had before Butter Bloom, light and dark: none may come back. */
const RETIRED_COLOURS = [
  '#1b1d21',
  '#6b7079',
  '#ffffff',
  '#f4f5f7',
  '#e2e4e8',
  '#eef1f6',
  '#e3eafb',
  '#2b59c3',
  '#fff4e5',
  '#7a4b00',
  '#b42318',
  '#eaf1ff',
  '#1f3f8a',
  '#e6e7ea',
  '#9298a2',
  '#17181b',
  '#202226',
  '#2e3136',
  '#24272c',
  '#253048',
  '#8fb0ff',
  '#10131a',
  '#3a2c12',
  '#ffd28a',
  '#ff8f84',
  '#1d2840',
  '#b8cbff',
  '#fff',
];
const RETIRED_VARIABLES = [
  '--fg',
  '--muted',
  '--bg',
  '--surface',
  '--line',
  '--hover',
  '--cursor',
  '--accent-fg',
  '--warn-bg',
  '--warn-fg',
  '--danger',
  '--info-bg',
  '--info-fg',
  '--mono',
];

describe('design tokens', () => {
  it('hold the Butter Bloom palette exactly', () => {
    expect(PALETTE).toEqual({
      mainBackground: '#FFFCF4',
      secondarySurface: '#FFF7E5',
      elevatedSurface: '#F7EBCF',
      primaryAccent: '#F5C84C',
      secondaryAccent: '#E9AC25',
      primaryText: '#17191F',
      secondaryText: '#74716A',
      border: '#E9DFC9',
      success: '#35A879',
      warning: '#D88B32',
      error: '#D95C5C',
    });
  });

  it('are the only colour literals in the front end', () => {
    const files = sourceFiles();
    expect(files).toContain(path.join(SRC, 'entrypoints', 'sidepanel', 'style.css'));
    expect(files.filter((file) => file !== TOKENS_FILE).flatMap(colourLiterals)).toEqual([]);
  });

  it('leave no trace of the retired palette', () => {
    const found = sourceFiles().flatMap((file) => {
      const code = stripComments(fs.readFileSync(file, 'utf8'));
      return [
        ...RETIRED_COLOURS.filter((hex) => new RegExp(`${hex}(?![0-9a-f])`, 'i').test(code)),
        ...RETIRED_VARIABLES.filter((name) => new RegExp(`var\\(${name}\\)`).test(code)),
      ].map((value) => `${path.relative(SRC, file)}: ${value}`);
    });
    expect(found).toEqual([]);
    expect(fs.readFileSync(path.join(SRC, 'entrypoints', 'sidepanel', 'style.css'), 'utf8')).not.toMatch(
      /prefers-color-scheme/,
    );
  });

  it('define every custom property the styles read', () => {
    const defined = new Set(Object.keys(tokenDeclarations()));
    const styles = sourceFiles().filter(holdsCss);
    const undefinedReads = styles.flatMap((file) => {
      const code = stripComments(fs.readFileSync(file, 'utf8'));
      const local = new Set([...code.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]));
      // `--c` is the overlay's per-box component colour, set inline by overlay.ts.
      local.add('--c');
      return [...code.matchAll(/var\((--[\w-]+)/g)]
        .map((match) => match[1] ?? '')
        .filter((name) => !defined.has(name) && !local.has(name))
        .map((name) => `${path.relative(SRC, file)}: ${name}`);
    });
    expect(undefinedReads).toEqual([]);
  });

  it('serve the panel and the inside of the overlay alike', () => {
    expect(TOKENS_CSS.startsWith(':root, :host > * {')).toBe(true);
    expect(TOKENS_CSS).toContain('--palette-main-background: #FFFCF4;');
    expect(TOKENS_CSS).toContain('--surface-base: var(--palette-main-background);');
  });
});

describe('the scanner', () => {
  const scan = (code: string, css: boolean) =>
    colourLiteralsIn(code, css).map((hit) => hit.split(' ').slice(1).join(' '));

  it('finds hex, functions and names in CSS', () => {
    expect(scan('a { color: #abc; background: rgb(0 0 0); border-color: white; }', true)).toEqual([
      '#abc',
      'rgb(',
      'white',
    ]);
  });

  it('leaves private members, property names and comments alone', () => {
    expect(scan('this.#add(x); white-space: nowrap; /* white #fff */', true)).toEqual([]);
    expect(scan("const label = 'red';", false)).toEqual([]);
  });
});

describe('contrast', () => {
  it.each(CONTRAST_PAIRS)(
    '$foreground on $background meets $minimum:1 ($use)',
    ({ foreground, background, minimum }) => {
      expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(minimum);
    },
  );

  it.each(AVOIDED_PAIRS)(
    '$foreground on $background is under $minimum:1, so it is avoided',
    ({ foreground, background, minimum }) => {
      expect(contrastRatio(foreground, background)).toBeLessThan(minimum);
    },
  );

  it('computes the ratio WCAG tools give for the palette extremes', () => {
    expect(contrastRatio('primaryText', 'mainBackground')).toBeCloseTo(17.14, 1);
  });
});
