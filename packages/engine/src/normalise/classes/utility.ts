/**
 * Atomic utility classes: Tailwind, plus Bootstrap's utility and grid classes
 * that many of the same pages use. They describe one CSS property each, which
 * the style vector already carries, so they are ignored as tokens (plan §6.2).
 *
 * The test is structural rather than a list of every utility:
 *
 * - Tailwind-only syntax: variants (`md:flex`), arbitrary values
 *   (`w-[13px]`, `h-(--height)`), fractions (`w-1/2`), `!`, `@container`.
 * - Colour and effect heads (`text-`, `bg-`, `border-`, `ring-`,
 *   `transition-`…) with any value: design systems name their colours
 *   (`text-muted-foreground`, `bg-light-charcoal`), so no value list can keep up.
 * - Other property heads (`px`, `gap`, `rounded`, `flex`…) only with a value
 *   that looks like a scale step, size or keyword (`4`, `lg`, `center`). So
 *   `flex-1` and `rounded-lg` are utilities, while `flex-item`, which only
 *   starts like one, stays human.
 */

/** Heads whose value is a colour, an easing or another open-ended name. */
const ANY_VALUE_HEADS: ReadonlySet<string> = new Set(
  (
    'text bg border ring outline divide decoration fill stroke from via to accent caret placeholder ' +
    'shadow transition ease align inset'
  ).split(' '),
);

/** Heads that are utilities only with a value from VALUE_KEYWORDS or a number. */
const VALUE_HEADS: ReadonlySet<string> = new Set(
  (
    'p px py pt pr pb pl ps pe m mx my mt mr mb ml ms me w h min max size gap space ' +
    'font leading tracking rounded underline ' +
    'flex grid grow shrink basis order col row items justify content self place ' +
    'top right bottom left start end z opacity overflow whitespace break cursor select pointer ' +
    'object aspect duration delay transform translate scale rotate skew origin ' +
    'blur backdrop drop columns scroll snap touch line list table float ' +
    'd fs fw lh g gx gy offset'
  ).split(' '),
);

/** Last segments that read as a utility's value. */
const VALUE_KEYWORDS: ReadonlySet<string> = new Set(
  (
    'px auto full screen min max fit none xs sm md lg xl base ' +
    'center left right start end between around evenly stretch baseline wrap nowrap reverse col row ' +
    'hidden visible scroll clip bold semibold medium light normal thin extrabold mono sans serif ' +
    'tight snug relaxed loose wide wider widest tighter ' +
    'white black transparent current inherit ' +
    'primary secondary success danger warning info dark muted body ' +
    'pointer default cover contain square video solid dashed dotted double inner ' +
    'flex block inline grid contents italic uppercase lowercase capitalize truncate through dense'
  ).split(' '),
);

/** Whole-class utilities with no value part. */
const BARE_UTILITIES: ReadonlySet<string> = new Set(
  (
    'flex grid block inline inline-block inline-flex inline-grid contents table hidden invisible visible ' +
    'relative absolute fixed sticky static isolate truncate uppercase lowercase capitalize italic underline ' +
    'antialiased border rounded shadow ring outline grow shrink transition transform group peer ' +
    'sr-only not-sr-only container container-fluid row clearfix'
  ).split(' '),
);

const isValue = (segment: string): boolean =>
  /^\d+(?:\.\d+)?$/.test(segment) || /^\d*x[sl]$/.test(segment) || VALUE_KEYWORDS.has(segment);

export function isUtilityClass(className: string): boolean {
  if (/[:[(/!@]/.test(className)) return true;
  if (BARE_UTILITIES.has(className)) return true;
  const segments = className.replace(/^-/, '').split('-');
  if (segments.length < 2) return false;
  const [head, last] = [segments[0] ?? '', segments[segments.length - 1] ?? ''];
  return ANY_VALUE_HEADS.has(head) || (VALUE_HEADS.has(head) && isValue(last));
}
