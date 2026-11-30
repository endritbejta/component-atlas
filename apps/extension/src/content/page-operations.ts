import {
  handleOperation,
  OperationError,
  type Transport,
  type Unsubscribe,
} from '@component-atlas/messaging';
import {
  captureFrameOperation,
  captureHideOperation,
  captureReleaseOperation,
  highlightClearOperation,
  highlightOperation,
  measureOperation,
  pageChangedOperation,
  scrollToOperation,
  scrollWindowOperation,
  viewportChangedOperation,
  type DocumentRect,
  type ScrollToErrorCode,
} from '@component-atlas/schema';
import {
  LAZY_CAPTURE_QUIET_MS,
  PAGE_CHANGE_REPORT_MS,
  PAINT_WAIT_TIMEOUT_MS,
  SCROLL_SETTLE_TIMEOUT_MS,
} from '../config';
import { measureFrame } from './capture/measure-frame';
import { afterNextPaint } from './capture/paint';
import { watchViewport } from './capture/watch-viewport';
import type { OverlayGroup } from './overlay/overlay';
import type { PageSession } from './page-session';
import type { ElementRegistry } from './registry/element-registry';
import { watchPageChanges } from './registry/page-changes';

/**
 * Serves the operations the panel runs after a scan (highlight, measure,
 * scrollTo, page.changed, and the thumbnail captures' frame, overlay hiding,
 * scrolling and viewport changes) on one port. Returns a function that stops serving.
 */
export function servePageOperations(transport: Transport, session: PageSession): Unsubscribe {
  const { overlay } = session;
  const stops = [
    handleOperation(transport, highlightOperation, ({ scanId, layer, groups }) => {
      const registry = session.registryFor(scanId);
      const missing: number[] = [];
      const overlayGroups = groups.map(({ colour, nodes }): OverlayGroup => ({
        colour,
        sources: nodes.map((id) => {
          if (!registry.resolve(id)) missing.push(id);
          return () => registry.resolve(id);
        }),
      }));
      overlay.show(layer, overlayGroups);
      return { missing };
    }),

    handleOperation(transport, highlightClearOperation, ({ layer }) => {
      overlay.clear(layer);
      return {};
    }),

    handleOperation(transport, scrollToOperation, async ({ scanId, node, colour }) => {
      const registry = session.registryFor(scanId);
      const element = registry.resolve(node);
      if (!element)
        throw new OperationError<ScrollToErrorCode>('not_on_page', `Node ${node} is no longer on the page.`);
      await scrollIntoViewAndSettle(element);
      overlay.pulse(() => registry.resolve(node), colour);
      return { rect: documentRect(element) };
    }),

    handleOperation(transport, measureOperation, ({ scanId, nodes }) => {
      const registry = session.registryFor(scanId);
      return { rects: nodes.map((id) => measureNode(registry, id)) };
    }),

    handleOperation(transport, captureFrameOperation, ({ scanId, nodes }) =>
      measureFrame(session.registryFor(scanId), nodes),
    ),

    handleOperation(transport, captureHideOperation, async () => {
      const { lease, wasShowing } = session.overlayLeases.acquire();
      if (wasShowing) await afterNextPaint(window, PAINT_WAIT_TIMEOUT_MS);
      return { lease, scrollX, scrollY };
    }),

    handleOperation(transport, captureReleaseOperation, ({ lease }) => {
      session.overlayLeases.release(lease);
      return {};
    }),

    handleOperation(transport, scrollWindowOperation, async ({ x, y }) => {
      // Instant, whatever the page's `scroll-behavior`: the capture follows at once.
      window.scrollTo({ left: x, top: y, behavior: 'instant' });
      await afterNextPaint(window, PAINT_WAIT_TIMEOUT_MS);
      return { x: scrollX, y: scrollY };
    }),

    handleOperation(
      transport,
      viewportChangedOperation,
      (_request, { signal, reportProgress }) =>
        new Promise((resolve) => {
          const stop = watchViewport(window, reportProgress, LAZY_CAPTURE_QUIET_MS);
          signal.addEventListener(
            'abort',
            () => {
              stop();
              resolve({});
            },
            { once: true },
          );
        }),
    ),

    handleOperation(transport, pageChangedOperation, ({ scanId }, { signal, reportProgress }) => {
      const registry = session.registryFor(scanId);
      // Runs until the panel cancels it (then handleOperation answers `cancelled`) or a new scan replaces this one.
      return new Promise((resolve, reject) => {
        const stopWatching = watchPageChanges(registry, reportProgress, {
          isOwnNode: overlay.isOwnNode,
          reportAfterMs: PAGE_CHANGE_REPORT_MS,
        });
        const stopListening = session.onScanReplaced(() => {
          finish();
          reject(new OperationError('stale_scan', 'The page was scanned again.'));
        });
        const finish = () => {
          stopWatching();
          stopListening();
        };
        signal.addEventListener(
          'abort',
          () => {
            finish();
            resolve({});
          },
          { once: true },
        );
      });
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}

function measureNode(registry: ElementRegistry, id: number): DocumentRect | null {
  const element = registry.resolve(id);
  return element ? documentRect(element) : null;
}

function documentRect(element: Element): DocumentRect {
  const { left, top, width, height } = element.getBoundingClientRect();
  return [left + scrollX, top + scrollY, width, height];
}

/**
 * Scrolls `element` to the middle of the view, smoothly unless the user
 * prefers reduced motion, and resolves once scrolling has ended (or after
 * SCROLL_SETTLE_TIMEOUT_MS, as `scrollend` never fires when nothing scrolls far).
 * An element already fully in view is left where it is.
 */
async function scrollIntoViewAndSettle(element: Element): Promise<void> {
  const { top, bottom, left, right } = element.getBoundingClientRect();
  if (top >= 0 && left >= 0 && bottom <= innerHeight && right <= innerWidth) return;

  const settled = new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      document.removeEventListener('scrollend', done, true);
      resolve();
    };
    const timer = setTimeout(done, SCROLL_SETTLE_TIMEOUT_MS);
    document.addEventListener('scrollend', done, true);
  });
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  element.scrollIntoView({
    block: 'center',
    inline: 'nearest',
    behavior: reduceMotion ? 'instant' : 'smooth',
  });
  await settled;
}
