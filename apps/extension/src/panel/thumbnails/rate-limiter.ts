/** A call budget: at most `maxCalls` started in any `perMs` window. */
export interface RateLimit {
  readonly maxCalls: number;
  readonly perMs: number;
  /** Times a call the far side still refused for its rate is retried before its error is thrown. */
  readonly maxRetries: number;
}

/** Time, injected so tests run on a virtual clock. */
export interface Clock {
  now(): number;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
}

export const realClock: Clock = {
  now: () => performance.now(),
  sleep: (ms, signal) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason as Error);
        return;
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', abort);
        resolve();
      }, ms);
      const abort = () => {
        clearTimeout(timer);
        reject(signal?.reason as Error);
      };
      signal?.addEventListener('abort', abort, { once: true });
    }),
};

/**
 * Runs calls one at a time, starting no more than the limit allows in any
 * window (a sliding window over the start times), and retries a call that
 * fails because the far side counts differently: Chrome rejects a capture
 * over its rate with an error rather than queueing it.
 */
export class RateLimiter {
  /** Start times of the latest calls, oldest first; never more than `maxCalls`. */
  readonly #starts: number[] = [];
  #tail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly limit: RateLimit,
    private readonly isRateLimited: (error: unknown) => boolean,
    private readonly clock: Clock = realClock,
  ) {
    if (limit.maxCalls < 1 || limit.perMs <= 0) throw new RangeError('A rate limit allows at least one call');
  }

  /** Queues `call` behind the calls before it. Rejects with its error, or the signal's reason once aborted. */
  run<T>(call: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const result = this.#tail.then(() => this.#attempt(call, signal));
    this.#tail = result.catch(() => undefined);
    return result;
  }

  async #attempt<T>(call: () => Promise<T>, signal: AbortSignal | undefined): Promise<T> {
    for (let retry = 0; ; retry++) {
      signal?.throwIfAborted();
      await this.#slot(signal);
      try {
        return await call();
      } catch (error) {
        if (!this.isRateLimited(error) || retry >= this.limit.maxRetries) throw error;
      }
    }
  }

  /** Waits until one more start fits the window, then records it. */
  async #slot(signal: AbortSignal | undefined): Promise<void> {
    const { maxCalls, perMs } = this.limit;
    if (this.#starts.length >= maxCalls) {
      const oldest = this.#starts[this.#starts.length - maxCalls] ?? 0;
      const wait = oldest + perMs - this.clock.now();
      if (wait > 0) await this.clock.sleep(wait, signal);
    }
    this.#starts.push(this.clock.now());
    if (this.#starts.length > maxCalls) this.#starts.shift();
  }
}
