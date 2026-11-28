import { WordHasher, hashString, toHex, type Hash64 } from '../hash';
import { nodeToken } from '../normalise/token';
import type { LogicalTree } from '../tree/logical-tree';

/**
 * Shape hashes (plan §6.5): Merkle-style over node tokens on the logical tree
 * (wrappers already collapsed), with run-length collapsing of children.
 *
 *   shape(n, 0) = H(token(n))
 *   shape(n, d) = H(token(n), runs(shape(c, d - 1) for c in children(n)))
 *
 * `runs` folds consecutive equal child hashes in once, with a run marker:
 * [A, A, A, B] → A+, B. A nav with 5 links and one with 8 then hash the same;
 * one link versus several still differ.
 *
 * The depth bound matters: two cards that differ only four levels down (an
 * icon inside a badge inside a footer) still group exactly; approximate
 * similarity over path shingles sees the deeper levels later.
 */
export interface ShapeHashes {
  /** Hash of the logical node `id` seeing `depth` levels below it (0 ≤ depth ≤ the computed depth). */
  at(id: number, depth: number): string;
  readonly depth: number;
}

/** Marks a child run of two or more equal siblings. Any constant works; it only has to differ from "no marker". */
const RUN_MARKER = 0x2b2b2b2b;

/**
 * Computes every level for every logical node, one pass per level. Lanes live
 * in typed arrays and children are folded in as numbers; building and
 * hashing `token(child,child+,…)` strings made this the slowest stage by far.
 * Hex strings are made only for the hashes someone reads.
 */
export function computeShapeHashes(logical: LogicalTree, depth: number): ShapeHashes {
  const { nodes } = logical.tree;
  const count = nodes.length;
  const tokenHashes = new Map<string, Hash64>();
  const tokens: Hash64[] = new Array<Hash64>(count);
  for (const id of logical.nodes) {
    const token = nodeToken(nodes[id] ?? missing(id));
    let hash = tokenHashes.get(token);
    if (!hash) tokenHashes.set(token, (hash = hashString(token)));
    tokens[id] = hash;
  }

  const lanes: { a: Uint32Array; b: Uint32Array }[] = [];
  const level0 = { a: new Uint32Array(count), b: new Uint32Array(count) };
  for (const id of logical.nodes) [level0.a[id], level0.b[id]] = tokens[id] ?? missing(id);
  lanes.push(level0);

  const hasher = new WordHasher();
  for (let d = 1; d <= depth; d++) {
    const below = lanes[d - 1] ?? level0;
    const level = { a: new Uint32Array(count), b: new Uint32Array(count) };
    for (const id of logical.nodes) {
      hasher.reset(tokens[id] ?? missing(id));
      const children = logical.childrenOf(id);
      for (let i = 0; i < children.length; i++) {
        const child = children[i] ?? 0;
        const previous = children[i - 1];
        const repeats =
          previous !== undefined &&
          below.a[child] === below.a[previous] &&
          below.b[child] === below.b[previous];
        if (!repeats) {
          hasher.word(below.a[child] ?? 0).word(below.b[child] ?? 0);
        } else if (i === 1 || !sameLanes(below, previous, children[i - 2])) {
          // Second member of a run: mark it once. Further members add nothing, so 2 and 8 links hash alike.
          hasher.word(RUN_MARKER);
        }
      }
      [level.a[id], level.b[id]] = hasher.word(children.length === 0 ? 0 : 1).digest();
    }
    lanes.push(level);
  }

  const hex = lanes.map(() => new Map<number, string>());
  return {
    depth,
    at(id, d) {
      const level = lanes[d];
      if (!level || logical.logicalOf[id] !== id)
        throw new RangeError(`No shape hash for node ${id} at depth ${d}`);
      const cache = hex[d] ?? new Map<number, string>();
      let value = cache.get(id);
      if (value === undefined) cache.set(id, (value = toHex([level.a[id] ?? 0, level.b[id] ?? 0])));
      return value;
    },
  };
}

function sameLanes(
  level: { a: Uint32Array; b: Uint32Array },
  x: number | undefined,
  y: number | undefined,
): boolean {
  return x !== undefined && y !== undefined && level.a[x] === level.a[y] && level.b[x] === level.b[y];
}

function missing(id: number): never {
  throw new RangeError(`No node ${id}`);
}

/** A run of equal consecutive values. */
export interface Run<T> {
  readonly value: T;
  /** Index of the run's first element in the input. */
  readonly start: number;
  readonly length: number;
}

/** Groups consecutive equal values: [A, A, B, A] → [A×2, B×1, A×1]. */
export function runsOf<T>(values: readonly T[]): Run<T>[] {
  const runs: Run<T>[] = [];
  values.forEach((value, index) => {
    const last = runs[runs.length - 1];
    if (last && last.value === value) runs[runs.length - 1] = { ...last, length: last.length + 1 };
    else runs.push({ value, start: index, length: 1 });
  });
  return runs;
}
