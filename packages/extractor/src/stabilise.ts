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
 * Waits until the page has loaded and gone quiet (plan §6.1): readyState is
 * `complete`, no resource has finished for RESOURCE_QUIET_MS and the DOM has
 * not changed for MUTATION_QUIET_MS. Gives up after STABILISE_TIMEOUT_MS.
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
  let lastMutation = started;
  const mutations = new MutationObserver(() => {
    lastMutation = clock.now();
  });
  mutations.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });

  try {
    for (;;) {
      throwIfCancelled(signal);
      const now = clock.now();
      const quiet =
        document.readyState === 'complete' &&
        now - lastResourceEnd(view) >= RESOURCE_QUIET_MS &&
        now - lastMutation >= MUTATION_QUIET_MS;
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
