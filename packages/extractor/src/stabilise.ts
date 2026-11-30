import {
  DEEP_SCAN_MAX_SCREENS,
  DEEP_SCAN_STEP_MS,
  MUTATION_QUIET_MS,
  RESOURCE_QUIET_MS,
  STABILISE_POLL_MS,
  STABILISE_TIMEOUT_MS,
} from './config';
import { throwIfCancelled } from './errors';
import type { Clock } from './host';

/**
 * Tracks whether the DOM has stopped growing or shrinking: the element count
 * leaving the range it has already been in. Churn that keeps the count within
 * that range (a ticker swapping one span for another, a carousel, an animated
 * SVG changing attributes, a hydration that replaces a subtree with the same
 * number of elements) does not count: an animated page never stops it, so
 * waiting for it only ever ran into the timeout (task 10's benchmark: Stripe's
 * marquee and Tailwind's animated SVG kept the scan waiting 5 s).
 */
export class PopulationTracker {
  #count = 0;
  #low = 0;
  #high = 0;
  #lastChange: number;

  constructor(startedAt: number) {
    this.#lastChange = startedAt;
  }

  /** Records that `delta` elements were added (positive) or removed (negative) at `at`. */
  change(delta: number, at: number): void {
    if (delta === 0) return;
    this.#count += delta;
    if (this.#count > this.#high || this.#count < this.#low) {
      this.#high = Math.max(this.#high, this.#count);
      this.#low = Math.min(this.#low, this.#count);
      this.#lastChange = at;
    }
  }

  /** When the element count last reached a new high or low. */
  get lastChange(): number {
    return this.#lastChange;
  }
}

/** Elements a batch of mutations added, minus those it removed, whole subtrees included. */
export function elementDelta(records: readonly MutationRecord[]): number {
  let delta = 0;
  for (const record of records) {
    for (const node of record.addedNodes) delta += subtreeElements(node);
    for (const node of record.removedNodes) delta -= subtreeElements(node);
  }
  return delta;
}

function subtreeElements(node: Node): number {
  return node.nodeType === 1 ? 1 + (node as Element).getElementsByTagName('*').length : 0;
}

/**
 * Waits until the page has loaded and gone quiet (plan §6.1): the document is
 * parsed, no resource has finished for RESOURCE_QUIET_MS and the element count
 * has not left its range for MUTATION_QUIET_MS (see PopulationTracker). Gives
 * up after STABILISE_TIMEOUT_MS.
 *
 * The plan asks for `readyState === 'complete'`. A page whose `load` never
 * fires (a request that never finishes: NPR, TechCrunch and Allbirds in the
 * corpus) then always waited the full timeout. Everything `load` waits for
 * that changes the page, images and frames, finishes as a resource, which the
 * resource-quiet rule waits for anyway; so a parsed document is enough.
 *
 * @returns whether the page settled before the timeout
 */
export async function waitForStability(
  document: Document,
  clock: Clock,
  signal?: AbortSignal,
): Promise<boolean> {
  const view = document.defaultView;
  const started = clock.now();
  const population = new PopulationTracker(started);
  const mutations = new MutationObserver((records) => {
    population.change(elementDelta(records), clock.now());
  });
  mutations.observe(document, { subtree: true, childList: true });

  try {
    for (;;) {
      throwIfCancelled(signal);
      const now = clock.now();
      const quiet =
        document.readyState !== 'loading' &&
        now - lastResourceEnd(view) >= RESOURCE_QUIET_MS &&
        now - population.lastChange >= MUTATION_QUIET_MS;
      if (quiet) return true;
      if (now - started >= STABILISE_TIMEOUT_MS) return false;
      await clock.sleep(STABILISE_POLL_MS);
    }
  } finally {
    mutations.disconnect();
  }
}

/**
 * When the latest resource finished loading, on the performance timeline.
 * Reads the timeline on every poll rather than observing it: the resource
 * buffer can be full (250 entries by default), but the last entry's end is
 * still the best signal available, and polling keeps this stateless.
 */
function lastResourceEnd(view: Window | null): number {
  if (!view) return 0;
  const entries = view.performance.getEntriesByType('resource');
  let latest = 0;
  for (const entry of entries) latest = Math.max(latest, (entry as PerformanceResourceTiming).responseEnd);
  return latest;
}

/**
 * Deep scan: scrolls one viewport every DEEP_SCAN_STEP_MS, up to
 * DEEP_SCAN_MAX_SCREENS or until the page stops growing at its bottom, so
 * lazily rendered content exists before extraction. Restores the scroll
 * position afterwards, even when cancelled.
 *
 * @param onScreen called after each screen with the number scrolled so far
 */
export async function deepScroll(
  document: Document,
  clock: Clock,
  { signal, onScreen }: { signal?: AbortSignal | undefined; onScreen?: (screens: number) => void } = {},
): Promise<void> {
  const view = document.defaultView;
  const scroller = document.scrollingElement;
  if (!view || !scroller) return;
  const { scrollX, scrollY } = view;

  let screens = 0;
  try {
    while (screens < DEEP_SCAN_MAX_SCREENS) {
      throwIfCancelled(signal);
      const heightBefore = scroller.scrollHeight;
      const atBottom = view.scrollY + view.innerHeight >= heightBefore - 1;
      view.scrollBy({ top: view.innerHeight, behavior: 'instant' });
      screens++;
      onScreen?.(screens);
      await clock.sleep(DEEP_SCAN_STEP_MS);
      // At the bottom and nothing new loaded in: the page has stopped growing.
      if (atBottom && scroller.scrollHeight <= heightBefore) break;
    }
  } finally {
    view.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
  }
}
