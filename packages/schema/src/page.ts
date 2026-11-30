import { z } from 'zod';
import {
  defineOperation,
  type ErrorCodeOf,
  type ProgressOf,
  type RequestOf,
  type ResultOf,
} from './operation';

/**
 * Operations the side panel runs on a scanned page, after the scan, over the
 * same port. Node ids are indices into that scan's snapshot, so every request
 * names its scan: the page answers `stale_scan` once the tab has been scanned
 * again or reloaded, instead of pointing at the wrong elements.
 */

const nodeId = z.number().int().nonnegative();
const scanId = z.string().min(1);
/** [x, y, width, height] of the border box in document coordinates, in CSS px. */
const documentRect = z.tuple([z.number(), z.number(), z.number().nonnegative(), z.number().nonnegative()]);
const colour = z.string().regex(/^#[0-9a-f]{6}$/);

/**
 * Overlay layers, bottom to top. Each holds its own set of outlines, so a
 * hover never disturbs the pinned focus, and X-ray stays under both.
 * - `xray`: every atom at once, one colour each.
 * - `focus`: the pinned atom, with numbered badges.
 * - `hover`: a transient outline while the pointer is over a row.
 */
export const HIGHLIGHT_LAYERS = ['xray', 'focus', 'hover'] as const;
export type HighlightLayer = (typeof HIGHLIGHT_LAYERS)[number];

/** The page no longer holds the scan the request refers to (rescanned or reloaded). */
const STALE_SCAN = 'stale_scan';

export const highlightGroupSchema = z.object({
  colour,
  /** Instances to outline, in badge order. */
  nodes: z.array(nodeId).min(1),
});

/** Replaces the outlines of one layer. An empty `groups` empties it. */
export const highlightOperation = defineOperation('highlight', {
  request: z.object({ scanId, layer: z.enum(HIGHLIGHT_LAYERS), groups: z.array(highlightGroupSchema) }),
  progress: z.never(),
  result: z.object({
    /** Requested nodes that are no longer on the page (removed, or re-rendered beyond recognition). */
    missing: z.array(nodeId),
  }),
  errorCodes: [STALE_SCAN],
});

/** Empties one layer, or every layer. Needs no scan: there is always something safe to clear. */
export const highlightClearOperation = defineOperation('highlight.clear', {
  request: z.object({ layer: z.enum(HIGHLIGHT_LAYERS).optional() }),
  progress: z.never(),
  result: z.object({}),
  errorCodes: [],
});

/** Scrolls one instance into view, then pulses its outline. */
export const scrollToOperation = defineOperation('scrollTo', {
  request: z.object({ scanId, node: nodeId, colour }),
  progress: z.never(),
  result: z.object({ rect: documentRect }),
  errorCodes: [STALE_SCAN, 'not_on_page'],
});

/**
 * Fresh rects for some nodes. The result is the plan's `rects` message: one
 * entry per requested node, in request order, null when it is no longer on the page.
 */
export const measureOperation = defineOperation('measure', {
  request: z.object({ scanId, nodes: z.array(nodeId) }),
  progress: z.never(),
  result: z.object({ rects: z.array(documentRect.nullable()) }),
  errorCodes: [STALE_SCAN],
});

/**
 * A subscription: the page reports, as progress, how much of the scanned DOM
 * has changed since the scan, whenever that changes. It never finishes on its
 * own; the caller cancels it or the port closes.
 */
export const pageChangedOperation = defineOperation('page.changed', {
  request: z.object({ scanId }),
  progress: z.object({
    /** Share of the scan's nodes that were mutated, removed or replaced since the scan: 0 to 1. */
    mutatedRatio: z.number().min(0).max(1),
    mutatedNodes: z.number().int().nonnegative(),
  }),
  result: z.object({}),
  errorCodes: [STALE_SCAN],
});

// --- Thumbnail capture ---------------------------------------------------------------
//
// The panel captures the visible tab itself (chrome.tabs.captureVisibleTab)
// and crops thumbnails out of the image; the page only measures, hides the
// overlay for the moment of the capture, and scrolls when the user asks for
// every thumbnail. Nothing is drawn or encoded in the page.

/**
 * How an element moves when the window scrolls: with the document (`flow`),
 * with it until it sticks (`sticky`), or not at all (`fixed`).
 */
export const POSITIONINGS = ['flow', 'sticky', 'fixed'] as const;

/**
 * What keeps an instance in view from being captured as it looks:
 * - `clipped`: an ancestor's overflow cuts part of it (an inner scroll container).
 * - `covered`: another element is painted over it (a sticky header, a dialog).
 * - `invisible`: it renders nothing (`visibility: hidden`, `opacity: 0`).
 */
export const OBSTRUCTIONS = ['clipped', 'covered', 'invisible'] as const;

const cssPx = z.number().nonnegative();

/** The window when the page was measured: scroll offsets and sizes in CSS px. */
export const captureViewportSchema = z.object({
  scrollX: z.number(),
  scrollY: z.number(),
  /** The layout viewport, scrollbars excluded. */
  width: cssPx,
  height: cssPx,
  /** Device pixels per CSS px: browser zoom times the screen's density. */
  pixelRatio: z.number().positive(),
  documentWidth: cssPx,
  documentHeight: cssPx,
});

export const frameInstanceSchema = z.object({
  rect: documentRect,
  /**
   * Set only for an instance at least partly inside the viewport: checking
   * styles and painting order costs layout work, so the rest are not checked.
   */
  view: z
    .object({
      positioning: z.enum(POSITIONINGS),
      obstruction: z.enum(OBSTRUCTIONS).nullable(),
    })
    .nullable(),
});

/**
 * Measures some instances for a capture: one entry per requested node, in
 * request order, null when it is no longer on the page.
 */
export const captureFrameOperation = defineOperation('capture.frame', {
  request: z.object({ scanId, nodes: z.array(nodeId) }),
  progress: z.never(),
  result: z.object({ viewport: captureViewportSchema, instances: z.array(frameInstanceSchema.nullable()) }),
  errorCodes: [STALE_SCAN],
});

/**
 * Hides the overlay until `capture.release` names the lease, or the lease
 * expires (a panel that went away never leaves the page without outlines).
 * Answers once the hidden overlay has been painted, with the scroll offsets
 * at that moment: a capture taken right after shows the page as measured
 * only if they have not moved.
 */
export const captureHideOperation = defineOperation('capture.hide', {
  request: z.object({}),
  progress: z.never(),
  result: z.object({ lease: z.string().min(1), scrollX: z.number(), scrollY: z.number() }),
  errorCodes: [],
});

/** Ends a lease: the overlay shows again once no lease holds it hidden. Unknown leases are ignored. */
export const captureReleaseOperation = defineOperation('capture.release', {
  request: z.object({ lease: z.string().min(1) }),
  progress: z.never(),
  result: z.object({}),
  errorCodes: [],
});

/**
 * Scrolls the window, instantly, and answers once a frame has been painted
 * there, with the offsets the page actually took (it clamps to its size).
 */
export const scrollWindowOperation = defineOperation('scrollWindow', {
  request: z.object({ x: z.number(), y: z.number() }),
  progress: z.never(),
  result: z.object({ x: z.number(), y: z.number() }),
  errorCodes: [],
});

/**
 * A subscription: reports, as progress, once the window or an inner container
 * has stopped scrolling or resizing for a moment, and when the tab is shown
 * again. The panel captures what has come into view. Like `page.changed`, it
 * never finishes on its own.
 */
export const viewportChangedOperation = defineOperation('viewport.changed', {
  request: z.object({}),
  progress: z.object({ scrollX: z.number(), scrollY: z.number(), visible: z.boolean() }),
  result: z.object({}),
  errorCodes: [],
});

export type DocumentRect = z.infer<typeof documentRect>;
export type HighlightGroup = z.infer<typeof highlightGroupSchema>;
export type HighlightRequest = RequestOf<typeof highlightOperation>;
export type HighlightResult = ResultOf<typeof highlightOperation>;
export type ScrollToErrorCode = ErrorCodeOf<typeof scrollToOperation>;
export type MeasureResult = ResultOf<typeof measureOperation>;
export type PageChange = ProgressOf<typeof pageChangedOperation>;
export type Positioning = (typeof POSITIONINGS)[number];
export type Obstruction = (typeof OBSTRUCTIONS)[number];
export type CaptureViewport = z.infer<typeof captureViewportSchema>;
export type FrameInstance = z.infer<typeof frameInstanceSchema>;
export type CaptureFrame = ResultOf<typeof captureFrameOperation>;
export type CaptureLease = ResultOf<typeof captureHideOperation>;
export type ViewportChange = ProgressOf<typeof viewportChangedOperation>;
