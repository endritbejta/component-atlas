/**
 * 64-bit hashing, as two independent 32-bit lanes (FNV-1a style, different
 * seeds and primes), each finished with the Murmur3 avalanche.
 *
 * Shape hashes are exact grouping keys, so a collision silently merges two
 * components. With 32 bits a 10,000-candidate page has about a 1% chance of
 * one; with 64 bits it is negligible. Not cryptographic, and need not be.
 */

const SEED_A = 0x811c9dc5;
const SEED_B = 0x050c5d1f;
const PRIME_A = 0x01000193;
const PRIME_B = 0x2c1b3c6d;

/** Murmur3's 32-bit finaliser: every input bit affects every output bit. */
export function fmix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A 64-bit hash as its two 32-bit lanes. */
export type Hash64 = readonly [a: number, b: number];

const hex8 = (n: number): string => n.toString(16).padStart(8, '0');

/** 16 lower-case hex digits. */
export const toHex = ([a, b]: Hash64): string => hex8(a) + hex8(b);

/** Hash of a string's UTF-16 code units. */
export function hashString(input: string): Hash64 {
  let a = SEED_A;
  let b = SEED_B;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    a = Math.imul(a ^ c, PRIME_A);
    b = Math.imul(b ^ c, PRIME_B);
  }
  // Fold the length in so inputs that differ only by trailing zero-chars still differ.
  return [fmix32(a ^ input.length), fmix32(b + input.length)];
}

/** `hashString` as 16 hex digits. */
export const hash64 = (input: string): string => toHex(hashString(input));

/**
 * Incremental hash over 32-bit words, for Merkle hashing without building
 * strings: a parent's hash folds in its children's lanes directly. Both lanes
 * absorb every word, so each output lane depends on all of the input.
 */
export class WordHasher {
  private a = SEED_A;
  private b = SEED_B;
  private length = 0;

  /** Starts over from `seed` (a node's token hash), so one instance serves a whole pass. */
  reset(seed: Hash64): this {
    this.a = seed[0];
    this.b = seed[1];
    this.length = 0;
    return this;
  }

  word(value: number): this {
    this.a = Math.imul(this.a ^ value, PRIME_A);
    this.a = (this.a << 13) | (this.a >>> 19);
    this.b = Math.imul(this.b ^ value, PRIME_B);
    this.b = (this.b << 17) | (this.b >>> 15);
    this.length += 1;
    return this;
  }

  digest(): Hash64 {
    return [fmix32(this.a ^ this.length), fmix32(this.b + this.length)];
  }
}
