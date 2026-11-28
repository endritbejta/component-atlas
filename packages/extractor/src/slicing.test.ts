import { describe, expect, it } from 'vitest';
import { ExtractorError } from './errors';
import type { Clock } from './host';
import { runSliced } from './slicing';

/** A clock that advances by `stepMs` every time it is read: each work step "costs" one read. */
function steppingClock(stepMs: number): Clock {
  let now = 0;
  return {
    now: () => (now += stepMs),
    sleep: () => Promise.resolve(),
  };
}

function* countTo(n: number) {
  for (let i = 1; i <= n; i++) yield i;
  return 'finished';
}

describe('runSliced', () => {
  it('runs the work to completion and returns its result', async () => {
    const host = { clock: steppingClock(1), yieldToHost: () => Promise.resolve() };
    await expect(runSliced(countTo(100), host)).resolves.toBe('finished');
  });

  it('yields to the host once a slice exceeds its budget, reporting progress at each yield', async () => {
    let yields = 0;
    const progress: number[] = [];
    const host = {
      clock: steppingClock(1), // 1 ms per step
      yieldToHost: () => {
        yields++;
        return Promise.resolve();
      },
    };

    await runSliced(countTo(50), host, { budgetMs: 12, onSlice: (done) => progress.push(done) });

    // Every 12 ms of work (12 steps) ends a slice: after steps 12, 24, 36 and 48.
    expect(yields).toBe(4);
    expect(progress).toEqual([12, 24, 36, 48]);
  });

  it('does not yield while the work fits in one slice', async () => {
    let yields = 0;
    const host = {
      clock: steppingClock(0.01),
      yieldToHost: () => {
        yields++;
        return Promise.resolve();
      },
    };
    await runSliced(countTo(100), host, { budgetMs: 12 });
    expect(yields).toBe(0);
  });

  it('stops with a cancelled ExtractorError after the yield during which the signal aborted', async () => {
    const controller = new AbortController();
    const host = {
      clock: steppingClock(20),
      yieldToHost: () => {
        controller.abort();
        return Promise.resolve();
      },
    };
    const run = runSliced(countTo(100), host, { budgetMs: 12, signal: controller.signal });
    await expect(run).rejects.toThrow(ExtractorError);
    await expect(run).rejects.toMatchObject({ code: 'cancelled' });
  });
});
