import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RateLimiter, type Clock } from './rate-limiter';

/** Virtual time: sleeping and working move the clock forward at once, so tests take no real time. */
class VirtualClock implements Clock {
  time = 0;
  now = () => this.time;
  sleep = (ms: number) => {
    this.time += ms;
    return Promise.resolve();
  };
}

class Refused extends Error {}
const isRefused = (error: unknown) => error instanceof Refused;
const LIMIT = { maxCalls: 2, perMs: 1000, maxRetries: 3 };

describe('RateLimiter', () => {
  it('runs calls one at a time, in the order they were queued', async () => {
    const clock = new VirtualClock();
    const limiter = new RateLimiter(LIMIT, isRefused, clock);
    const log: string[] = [];
    const call = (name: string) => () => {
      log.push(`start ${name}`);
      return Promise.resolve().then(() => {
        log.push(`end ${name}`);
        return name;
      });
    };
    expect(
      await Promise.all([limiter.run(call('a')), limiter.run(call('b')), limiter.run(call('c'))]),
    ).toEqual(['a', 'b', 'c']);
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
  });

  it('waits out the window once its calls are used up', async () => {
    const clock = new VirtualClock();
    const limiter = new RateLimiter(LIMIT, isRefused, clock);
    const starts: number[] = [];
    const call = () => {
      starts.push(clock.now());
      return Promise.resolve();
    };
    await Promise.all([
      limiter.run(call),
      limiter.run(call),
      limiter.run(call),
      limiter.run(call),
      limiter.run(call),
    ]);
    expect(starts).toEqual([0, 0, 1000, 1000, 2000]);
  });

  it('retries a call refused for the rate, then gives up with its error', async () => {
    const clock = new VirtualClock();
    const limiter = new RateLimiter(LIMIT, isRefused, clock);
    let attempts = 0;
    const flaky = () => (++attempts < 3 ? Promise.reject(new Refused('quota')) : Promise.resolve('captured'));
    expect(await limiter.run(flaky)).toBe('captured');
    expect(attempts).toBe(3);

    attempts = 0;
    const refused = () => {
      attempts++;
      return Promise.reject(new Refused('quota'));
    };
    await expect(limiter.run(refused)).rejects.toBeInstanceOf(Refused);
    expect(attempts).toBe(1 + LIMIT.maxRetries);
  });

  it('does not retry other failures, and a failure does not stop the calls queued after it', async () => {
    const limiter = new RateLimiter(LIMIT, isRefused, new VirtualClock());
    let attempts = 0;
    const broken = () => {
      attempts++;
      return Promise.reject(new Error('no access'));
    };
    const failed = limiter.run(broken);
    const next = limiter.run(() => Promise.resolve('next'));
    await expect(failed).rejects.toThrow('no access');
    expect(attempts).toBe(1);
    expect(await next).toBe('next');
  });

  it('rejects with the abort reason once its signal aborts, without calling', async () => {
    const limiter = new RateLimiter(LIMIT, isRefused, new VirtualClock());
    const controller = new AbortController();
    controller.abort(new Error('stopped'));
    let called = false;
    await expect(
      limiter.run(() => {
        called = true;
        return Promise.resolve();
      }, controller.signal),
    ).rejects.toThrow('stopped');
    expect(called).toBe(false);
  });

  it('never starts more calls than the limit in any window, retries included', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({ maxCalls: fc.integer({ min: 1, max: 4 }), perMs: fc.integer({ min: 100, max: 2000 }) }),
        // Each call: how long it works, how long the caller waited before queueing it, and how often it is refused.
        fc.array(
          fc.record({
            duration: fc.integer({ min: 0, max: 700 }),
            gap: fc.integer({ min: 0, max: 900 }),
            refusals: fc.integer({ min: 0, max: 2 }),
          }),
          { maxLength: 25 },
        ),
        async ({ maxCalls, perMs }, calls) => {
          const clock = new VirtualClock();
          const limiter = new RateLimiter({ maxCalls, perMs, maxRetries: 2 }, isRefused, clock);
          const starts: number[] = [];
          for (const { duration, gap, refusals } of calls) {
            clock.time += gap;
            let left = refusals;
            await limiter.run(() => {
              starts.push(clock.now());
              clock.time += duration;
              return left-- > 0 ? Promise.reject(new Refused('quota')) : Promise.resolve();
            });
          }
          for (const start of starts) {
            const inWindow = starts.filter((other) => other >= start && other < start + perMs);
            expect(inWindow.length).toBeLessThanOrEqual(maxCalls);
          }
        },
      ),
    );
  });
});
