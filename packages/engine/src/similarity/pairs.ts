/**
 * Unordered index pairs, packed into one safe integer each (`low * count +
 * high`) so a Set can de-duplicate them cheaply. Blocking stages produce
 * them; `unpackPairs` returns them sorted, so their order never depends on
 * the order they were found in.
 */
export const packPair = (low: number, high: number, count: number): number => low * count + high;

export const unpackPairs = (packed: Iterable<number>, count: number): [number, number][] =>
  [...packed].sort((x, y) => x - y).map((pair) => [Math.floor(pair / count), pair % count]);
