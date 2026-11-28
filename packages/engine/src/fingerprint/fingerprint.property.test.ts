import type { TextKind } from '@component-atlas/schema';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildExactAtoms } from '../atoms/exact-atoms';
import { selectCandidates } from '../candidates/select';
import { DEFAULT_SETTINGS } from '../config';
import { buildNodes, type ElementSpec } from '../testing/snapshot-builder';
import { buildLogicalTree } from '../tree/logical-tree';
import { buildSnapshotTree } from '../tree/snapshot-tree';
import { fingerprintCandidates } from './fingerprint';
import { computeShapeHashes } from './shape-hash';

const DEPTH = DEFAULT_SETTINGS.shapeHashDepth;

const TAGS = ['div', 'span', 'li', 'ul', 'a', 'img', 'button', 'article', 'h3', 'p', 'product-card'];
const ROLES = [null, 'button', 'link', 'listitem', 'navigation'];
const DISPLAYS = ['block', 'inline', 'flex-row', 'flex-col', 'grid'];
const TEXT_KINDS: readonly TextKind[] = ['short', 'long', 'price', 'number', 'date'];

const textArb = fc.option(fc.string({ minLength: 1, maxLength: 30 }), { nil: undefined });

/** Random element trees `levels` deep, up to 3 children each, with text, classes and attributes. */
function treeArb(levels: number): fc.Arbitrary<ElementSpec> {
  return fc.record({
    tag: fc.constantFrom(...TAGS),
    role: fc.constantFrom(...ROLES),
    text: textArb,
    classes: fc.array(fc.string({ minLength: 1, maxLength: 12 }), { maxLength: 3 }),
    attrs: fc.record({ href: fc.webUrl() }, { requiredKeys: [] }),
    style: fc.record({ display: fc.constantFrom(...DISPLAYS), boxShadow: fc.boolean() }),
    children: levels === 0 ? fc.constant<ElementSpec[]>([]) : fc.array(treeArb(levels - 1), { maxLength: 3 }),
  });
}

const TREE = treeArb(4);

const hashesOf = (root: ElementSpec): string[] => {
  const logical = buildLogicalTree(
    buildSnapshotTree(buildNodes(root)),
    DEFAULT_SETTINGS.wrapperRectTolerancePx,
  );
  const hashes = computeShapeHashes(logical, DEPTH);
  return logical.nodes.map((id) => hashes.at(id, DEPTH));
};

/** Rewrites every text, URL, class and attribute value in the tree, keeping which nodes have text at all. */
function rewriteContent(spec: ElementSpec, seed: number): ElementSpec {
  const kind = TEXT_KINDS[seed % TEXT_KINDS.length] ?? 'short';
  return {
    ...spec,
    text: spec.text === undefined ? undefined : { kind, len: seed % 97, sample: `rewritten ${seed}` },
    classes: (spec.classes ?? []).map((name) => `${name}-v${seed}`),
    attrs: spec.attrs?.href === undefined ? {} : { href: `https://elsewhere.test/${seed}.jpg` },
    scope: [`data-v-${seed.toString(16).padStart(8, '0')}`],
    children: (spec.children ?? []).map((child, i) => rewriteContent(child, seed + i + 1)),
  };
}

describe('shape hash properties', () => {
  it('never changes when text, image URLs or attribute values change', () => {
    fc.assert(
      fc.property(TREE, fc.nat(), (tree, seed) => {
        expect(hashesOf(rewriteContent(tree, seed))).toEqual(hashesOf(tree));
      }),
    );
  });

  it("never changes a parent's hash when siblings identical to a repeated child are appended", () => {
    fc.assert(
      fc.property(
        TREE,
        treeArb(3),
        fc.array(treeArb(3), { maxLength: 3 }),
        fc.integer({ min: 2, max: 4 }),
        fc.integer({ min: 1, max: 5 }),
        (parent, repeated, others, copies, extra) => {
          const withRun = (n: number): ElementSpec => ({
            ...parent,
            children: [...others, ...Array.from({ length: n }, () => repeated)],
          });
          // The root is the parent; ids of everything after the run shift, which must not matter.
          expect(hashesOf(withRun(copies + extra))[0]).toBe(hashesOf(withRun(copies))[0]);
        },
      ),
    );
  });
});

describe('exact atom properties', () => {
  it('gives identical atoms and ids whatever order the candidates arrive in', () => {
    const page = fc
      .array(treeArb(3), { minLength: 1, maxLength: 6 })
      .map((children) => ({ tag: 'body', children }));
    fc.assert(
      fc.property(
        page.chain((root) => {
          const logical = buildLogicalTree(
            buildSnapshotTree(buildNodes(root)),
            DEFAULT_SETTINGS.wrapperRectTolerancePx,
          );
          const ids = selectCandidates(logical, DEFAULT_SETTINGS).candidates;
          const candidates = fingerprintCandidates(logical, ids, DEFAULT_SETTINGS);
          return fc.tuple(
            fc.constant(candidates),
            fc.shuffledSubarray(candidates, { minLength: candidates.length }),
          );
        }),
        ([candidates, shuffled]) => {
          expect(buildExactAtoms(shuffled, 2)).toEqual(buildExactAtoms(candidates, 2));
        },
      ),
    );
  });
});
