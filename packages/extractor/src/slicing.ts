import { SLICE_BUDGET_MS } from './config';
import { throwIfCancelled } from './errors';
import type { ExtractorHost } from './host';

/**
 * A unit of work written as a generator: it yields after each small step,
 * with how many items it has done so far, and returns its result.
 */
export type SlicedWork<Result> = Generator<number, Result>;

export interface SliceOptions {
  signal?: AbortSignal | undefined;
  /** Called at every yield to the page with the work's latest count. */
  onSlice?: ((done: number) => void) | undefined;
  budgetMs?: number;
}

/**
 * Runs `work` in slices of about `budgetMs`, yielding to the page between
 * slices so no task blocks input for long. Checks for cancellation after
 * every yield, since that is when the caller's abort can have landed.
 */
export async function runSliced<Result>(
  work: SlicedWork<Result>,
  host: Pick<ExtractorHost, 'clock' | 'yieldToHost'>,
  { signal, onSlice, budgetMs = SLICE_BUDGET_MS }: SliceOptions = {},
): Promise<Result> {
  throwIfCancelled(signal);
  let sliceStart = host.clock.now();
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
    if (host.clock.now() - sliceStart < budgetMs) continue;
    onSlice?.(step.value);
    await host.yieldToHost();
    throwIfCancelled(signal);
    sliceStart = host.clock.now();
  }
}
