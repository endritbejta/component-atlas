/** Summary statistics of a benchmark's repeated runs. */
export interface Summary {
  runs: number;
  median: number;
  p95: number;
  min: number;
  max: number;
}

export class EmptySampleError extends Error {
  override readonly name = 'EmptySampleError';
}

/**
 * The value at percentile `p` (0-100) of `samples`, by the nearest-rank
 * method: always one of the samples, never an interpolation. With five runs
 * the p95 is the slowest run, which is the honest reading of five samples.
 * @throws EmptySampleError when there are no samples
 */
export function percentile(samples: readonly number[], p: number): number {
  if (samples.length === 0) throw new EmptySampleError('No samples to take a percentile of.');
  if (!(p >= 0 && p <= 100)) throw new RangeError(`Percentile ${p} is not within 0-100.`);
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1] ?? Number.NaN; // rank is within 1..length
}

/**
 * The median, as the plan's targets mean it: the middle run of an odd
 * number of runs, the mean of the middle two of an even number.
 * @throws EmptySampleError when there are no samples
 */
export function median(samples: readonly number[]): number {
  if (samples.length === 0) throw new EmptySampleError('No samples to take a median of.');
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? Number.NaN;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? Number.NaN) + upper) / 2;
}

/** @throws EmptySampleError when there are no samples */
export function summarise(samples: readonly number[]): Summary {
  return {
    runs: samples.length,
    median: median(samples),
    p95: percentile(samples, 95),
    min: percentile(samples, 0),
    max: percentile(samples, 100),
  };
}
