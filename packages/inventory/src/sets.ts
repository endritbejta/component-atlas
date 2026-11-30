/** |a ∩ b| / |a ∪ b| over distinct values; 0 when both are empty. */
export function jaccard(a: readonly string[], b: readonly string[]): number {
  const left = new Set(a);
  const right = new Set(b);
  let shared = 0;
  for (const value of left) if (right.has(value)) shared++;
  const union = left.size + right.size - shared;
  return union === 0 ? 0 : shared / union;
}

/** Values in every list, sorted. */
export function intersection(lists: readonly (readonly string[])[]): string[] {
  const [first = [], ...rest] = lists;
  return [...new Set(first)].filter((value) => rest.every((list) => list.includes(value))).sort();
}

export const sortedUnique = (values: Iterable<string>): string[] => [...new Set(values)].sort();

export const compareStrings = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
