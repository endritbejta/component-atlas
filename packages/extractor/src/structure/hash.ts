/**
 * A cheap structural hash: tag, role and leaf kind of a node, combined with
 * its children's hashes in order. Text, classes and attribute values never
 * enter it, so two product cards with different titles hash the same.
 *
 * 32-bit FNV-1a plus a multiply-xorshift mix. A collision only costs a few
 * extra style reads or a wrongly capped run, so 32 bits are plenty; the engine
 * computes its own, richer shape hashes later.
 *
 * The walker builds hashes incrementally (fold each child as it closes, then
 * combine with the node's token), because a node's leaf kind, and so its
 * token, is only known once all its children have been seen.
 */

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** The children fold of a node without children. */
export const NO_CHILDREN = FNV_OFFSET;

/** Hash of the node itself: tag, role and leaf kind. */
export function tokenHash(tag: string, role: string | null, leaf: string | null): number {
  const token = `${tag}|${role ?? ''}|${leaf ?? ''}`;
  let hash = FNV_OFFSET;
  for (let i = 0; i < token.length; i++) {
    hash = Math.imul(hash ^ token.charCodeAt(i), FNV_PRIME);
  }
  return hash >>> 0;
}

/** Folds the next child's hash into a running children fold. Order matters: [a, b] and [b, a] differ. */
export function foldChild(fold: number, childHash: number): number {
  let hash = Math.imul(fold ^ childHash, 0x9e3779b1);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x85ebca77);
  hash ^= hash >>> 13;
  return hash >>> 0;
}

/** The subtree hash of a node, from its token hash and its children fold. */
export const combine = (token: number, childrenFold: number): number => foldChild(token, childrenFold);

/** Convenience for callers that have all child hashes at hand. */
export const subtreeHash = (token: number, childHashes: readonly number[]): number =>
  combine(token, childHashes.reduce(foldChild, NO_CHILDREN));
