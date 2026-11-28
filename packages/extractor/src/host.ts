/**
 * What the extractor needs from its environment beyond the DOM itself. The
 * extension and the Playwright capture CLI differ exactly here, so these are
 * injected rather than reached for.
 */
export interface ExtractorHost {
  clock: Clock;
  /** Gives the page's event loop a turn between slices of work. */
  yieldToHost: () => Promise<void>;
  /**
   * Returns the shadow root to descend into, or null. Pages only expose open
   * roots; an extension can also reach closed ones (chrome.dom.openOrClosedShadowRoot).
   */
  resolveShadowRoot: (element: Element) => ShadowRoot | null;
}

export interface Clock {
  /** Milliseconds on the `performance.now()` timeline, which resource-timing entries also use. */
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

export const performanceClock: Clock = {
  now: () => performance.now(),
  sleep: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};

/**
 * `scheduler.yield()` resumes ahead of other queued tasks, so a scan finishes
 * sooner without blocking input. Where it is missing, a MessageChannel message
 * is the quickest macrotask that is not clamped like setTimeout(0).
 */
export function yieldToEventLoop(): Promise<void> {
  // Not in every Chromium the extension supports, so feature-test rather than trust lib.dom.
  const scheduler = (globalThis as { scheduler?: Partial<Scheduler> }).scheduler;
  if (typeof scheduler?.yield === 'function') return scheduler.yield();
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

export const openShadowRootsOnly = (element: Element): ShadowRoot | null => element.shadowRoot;

/** Defaults for a plain page context (Playwright, tests). Override what differs. */
export function createPageHost(overrides: Partial<ExtractorHost> = {}): ExtractorHost {
  return {
    clock: performanceClock,
    yieldToHost: yieldToEventLoop,
    resolveShadowRoot: openShadowRootsOnly,
    ...overrides,
  };
}
