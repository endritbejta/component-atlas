/**
 * Test-only: fast-check arbitraries shared by the engine's property tests.
 * Not exported from the package index.
 */
import fc from 'fast-check';
import { buildSnapshot, type ElementSpec } from './snapshot-builder';

const TAGS = ['div', 'span', 'li', 'a', 'img', 'button', 'article', 'h3', 'p', 'nav'];
const ROLES: Record<string, string | null> = {
  li: 'listitem',
  a: 'link',
  img: 'img',
  button: 'button',
  article: 'article',
  h3: 'heading',
  nav: 'navigation',
};
const BACKGROUNDS = ['rgba(0, 0, 0, 0)', 'rgb(255, 255, 255)', 'rgb(240, 240, 240)', 'rgb(0, 0, 255)'];
const RADII = ['0', '1-4', '5-12'] as const;

/** A random element tree, `levels` deep, with box styling that varies between copies. */
function treeArb(levels: number): fc.Arbitrary<ElementSpec> {
  return fc
    .record({
      tag: fc.constantFrom(...TAGS),
      text: fc.option(fc.constantFrom('a', 'bb', 'ccc'), { nil: undefined }),
      classes: fc.constantFrom<readonly string[]>(
        [],
        ['card'],
        ['btn'],
        ['btn', 'btn-primary'],
        ['nav-item'],
        ['root'],
      ),
      style: fc.record({
        display: fc.constantFrom('block', 'flex-row', 'inline'),
        backgroundColor: fc.constantFrom(...BACKGROUNDS),
        borderRadius: fc.constantFrom(...RADII),
      }),
      children:
        levels === 0 ? fc.constant<ElementSpec[]>([]) : fc.array(treeArb(levels - 1), { maxLength: 3 }),
    })
    .map((spec) => ({ ...spec, role: ROLES[spec.tag] ?? null }));
}

/** A page of a few templates, each repeated, so atoms, clusters and parts all occur. */
export const PAGE = fc
  .array(fc.tuple(treeArb(3), fc.integer({ min: 1, max: 4 })), { minLength: 1, maxLength: 4 })
  .chain((templates) =>
    fc.shuffledSubarray(
      templates.flatMap(([template, copies]) => Array.from({ length: copies }, () => template)),
      { minLength: templates.reduce((sum, [, copies]) => sum + copies, 0) },
    ),
  )
  .map((children) => buildSnapshot({ tag: 'body', children }));

/** Settings that merge eagerly, so the properties see many multi-atom clusters. */
export const LOOSE = { edgeThreshold: 0.4, mergeThreshold: 0.5 };
export const SETTINGS = fc.constantFrom({}, LOOSE, { ...LOOSE, partContainment: 0.5 });
