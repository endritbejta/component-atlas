import type { InventoryEntry, ThumbnailLookup } from '@component-atlas/inventory';
import type { Atom, Component, Variant } from '@component-atlas/schema';
import type { AtlasStore } from '@component-atlas/storage';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { CAPTURE_ALL, CAPTURE_RATE, THUMBNAIL_ENCODING, THUMBNAIL_SELECTION } from '../../config';
import { storageMessage } from '../history/storage-message';
import type { PageClient } from '../page-client';
import { ThumbnailCapturer } from './capturer';
import { decodeCapture } from './image-codec';
import { RateLimiter } from './rate-limiter';
import { atomsByNode, captureSubjects } from './subjects';
import { captureTab, isRateLimited, onTabShown } from './tab-capture';
import { ThumbnailSession, type ThumbnailImage, type ThumbnailState } from './thumbnail-session';
import { thumbnailView, type ThumbnailView } from './thumbnail-view';

/** Chrome's capture rate is per extension, so every scan the panel shows shares one limiter. */
const limiter = new RateLimiter(CAPTURE_RATE, isRateLimited);

export interface ThumbnailsInput {
  readonly store: AtlasStore;
  readonly scanId: string;
  readonly entries: readonly InventoryEntry[];
  readonly atoms: readonly Atom[];
  /** The page that can show this scan's instances; null when none can. */
  readonly page: PageClient | null;
  /** Capture from `page`: the live scan only. A saved scan shows what was stored with it. */
  readonly capture: boolean;
  readonly pageGone: boolean;
  /** Resolves true once the scan is in the history; null when it will not be (a `data:` page, say). */
  readonly saved: Promise<boolean> | null;
}

export interface Thumbnails {
  readonly state: ThumbnailState;
  componentView(component: Component): ThumbnailView;
  variantView(variant: Variant): ThumbnailView;
  /** Scrolls the page to a thumbnail's instance and pulses it; null when no live page can show it. */
  readonly reveal: ((image: ThumbnailImage, colour: string) => void) | null;
  /** Null when this scan cannot be captured: a saved scan, or the page is gone. */
  readonly captureAll: (() => void) | null;
  readonly cancelCaptureAll: () => void;
  /** Every thumbnail held, by atom id: for the export. */
  readonly lookup: ThumbnailLookup<ThumbnailImage>;
}

/**
 * The thumbnails of the scan the inventory shows: those stored with it, and,
 * for the live scan, those captured as instances come into view (on scan,
 * then whenever scrolling settles) or with "Capture all".
 */
export function useThumbnails(input: ThumbnailsInput): Thumbnails {
  const { store, scanId, page, capture, pageGone, saved, entries, atoms } = input;
  const capturing = capture && page !== null;

  const session = useMemo(
    () =>
      new ThumbnailSession({
        capturer: capturing ? createCapturer(page) : null,
        persist:
          saved &&
          ((thumbnails) => saved.then((ok) => (ok ? store.saveThumbnails(scanId, thumbnails) : null))),
        pageConnected: () => page?.connected ?? false,
        describeStorageError: storageMessage,
      }),
    [store, scanId, page, capturing, saved],
  );
  const state = useSyncExternalStore(session.subscribe, session.getState);

  const atomOf = useMemo(() => atomsByNode(atoms), [atoms]);
  useEffect(() => {
    session.setSubjects(captureSubjects(entries, atomOf, THUMBNAIL_SELECTION.candidatesPerVariant));
    session.requestPass(); // an override can list a component, or a variant, not captured yet
  }, [session, entries, atomOf]);

  useEffect(() => {
    let current = true;
    store.listThumbnails(scanId).then(
      (records) => {
        if (current) session.showStored(records);
      },
      (error: unknown) => {
        if (current) session.noteStorageError(error);
      },
    );
    return () => {
      current = false;
    };
  }, [store, scanId, session]);

  useEffect(() => {
    if (!capturing) return;
    const stop = session.start();
    const watching = new AbortController();
    page
      .watchViewport((change) => {
        if (change.visible) session.requestPass();
      }, watching.signal)
      .catch(() => undefined); // ends when the page goes; pageGone says so
    // Switching back to the scanned tab may not scroll or resize it, but it can be captured again.
    const stopWatchingTab = onTabShown(page.tabId, () => {
      session.requestPass();
    });
    return () => {
      watching.abort();
      stopWatchingTab();
      stop();
    };
  }, [session, page, capturing]);

  useEffect(() => {
    if (pageGone) session.pageGone();
  }, [session, pageGone]);

  return useMemo((): Thumbnails => {
    const live = page?.connected === true && !pageGone ? page : null;
    return {
      state,
      componentView: (component) =>
        thumbnailView(component.atoms, component.variants[0]?.id ?? component.id, state, capturing),
      variantView: (variant) => thumbnailView(variant.atoms, variant.id, state, capturing),
      reveal: live && ((image, colour) => void live.scrollTo(image.node, colour).catch(() => undefined)),
      captureAll: session.canCapture && capturing ? () => void session.captureAll() : null,
      cancelCaptureAll: () => {
        session.cancelCaptureAll();
      },
      lookup: (atomId) => state.images.get(atomId),
    };
  }, [state, session, page, pageGone, capturing]);
}

function createCapturer(page: PageClient): ThumbnailCapturer {
  return new ThumbnailCapturer({
    page,
    captureTab,
    decode: decodeCapture,
    limiter,
    rules: THUMBNAIL_SELECTION,
    maxDimensionPx: THUMBNAIL_ENCODING.maxDimensionPx,
    captureAll: CAPTURE_ALL,
    now: Date.now,
  });
}
