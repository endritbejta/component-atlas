import type { HighlightLayer } from '@component-atlas/schema';
import { BADGE_HEIGHT_PX, OVERLAY_HOST_TAG, OVERLAY_MEASURE_ENTRY, PULSE_DURATION_MS } from '../../config';
import { FrameBatch, type StaleBoxes } from './frame-batch';
import {
  isInsideContainer,
  movesOnWindowScroll,
  placeBox,
  type LayerKind,
  type LayerOrigins,
  type ViewportBox,
} from './geometry';
import { tokensStyleSheet } from '../../design/tokens';
import { HOST_STYLE, OVERLAY_CSS } from './overlay-styles';
import { composedParent, createPositioningResolver, type Positioning } from './positioning';

/**
 * Finds a box's element each time it is measured. The overlay never holds on
 * to elements itself: the registry's resolver follows re-rendered elements
 * and gives up on removed ones.
 */
export type ElementSource = () => Element | null;

export interface OverlayGroup {
  colour: string;
  sources: readonly ElementSource[];
}

/** Highlight layers plus the one-off pulse, which sits on top. */
type BoxLayer = HighlightLayer | 'pulse';

/** Only the focus layer numbers its boxes: hover is transient and X-ray would drown in badges. */
const NUMBERED: Record<BoxLayer, boolean> = { xray: false, focus: true, hover: false, pulse: false };

interface Box {
  readonly source: ElementSource;
  readonly element: HTMLDivElement;
  readonly badge: HTMLSpanElement | null;
  /** Last measured element and its positioning, reused by scroll-only passes. */
  target: Element | null;
  positioning: Positioning;
}

interface Mounted {
  host: HTMLElement;
  layers: Record<LayerKind, HTMLDivElement>;
}

export interface OverlayOptions {
  /** Shadow roots on the page whose scrolling and mutations also move boxes. */
  shadowRoots?: () => Iterable<ShadowRoot>;
}

/**
 * Draws outlines over page elements without changing the page: one host
 * element with a closed shadow root, inline `!important` host styles, no
 * global styles, and `pointer-events: none`.
 *
 * Boxes live in a document-coordinate layer, so plain window scrolling costs
 * nothing; boxes of fixed elements live in a viewport layer for the same
 * reason. Boxes are re-measured, at most once per frame, on resize, DOM
 * mutation and inner-container scroll (only the boxes in that container),
 * and on window scroll only for sticky elements. Each pass reads every rect
 * before writing any style, so it costs one layout however many boxes there are.
 */
export class Overlay {
  #mounted: Mounted | null = null;
  readonly #boxes = new Map<BoxLayer, Box[]>();
  readonly #batch: FrameBatch;
  #stopWatching: (() => void) | null = null;
  #pulseTimer: ReturnType<typeof setTimeout> | undefined;
  /** Open suspend() calls: the overlay is invisible while any is. */
  #suspensions = 0;

  constructor(
    private readonly document: Document,
    private readonly options: OverlayOptions = {},
  ) {
    const view = document.defaultView;
    if (!view) throw new Error('The overlay needs a document with a window.');
    this.#batch = new FrameBatch(view, (stale) => {
      this.#flush(stale);
    });
  }

  /** True for the overlay's host: its own insertion is not a page change. */
  readonly isOwnNode = (node: Node): boolean => node === this.#mounted?.host;

  /** Replaces one layer's boxes. Boxes are numbered from 1 within each group, in source order. */
  show(layer: HighlightLayer, groups: readonly OverlayGroup[]): void {
    this.#replace(layer, groups);
  }

  /** Empties one layer, or all of them. */
  clear(layer?: HighlightLayer): void {
    if (layer) {
      this.#replace(layer, []);
      return;
    }
    clearTimeout(this.#pulseTimer);
    for (const kind of [...this.#boxes.keys()]) this.#removeLayer(kind);
    this.#syncWatching();
  }

  /** Flashes an outline over one element for PULSE_DURATION_MS. */
  pulse(source: ElementSource, colour: string): void {
    clearTimeout(this.#pulseTimer);
    this.#replace('pulse', [{ colour, sources: [source] }]);
    this.#pulseTimer = setTimeout(() => {
      this.#replace('pulse', []);
    }, PULSE_DURATION_MS);
  }

  /**
   * Makes the overlay invisible, so a screenshot shows the page alone, until
   * every suspension has been resumed. Boxes keep their places meanwhile
   * (`visibility`, not `display`), so nothing needs measuring again after.
   * `wasShowing`: boxes were on screen, so a frame must be painted without
   * them before the screenshot.
   */
  suspend(): { wasShowing: boolean; resume: () => void } {
    const wasShowing = this.#suspensions === 0 && this.#mounted !== null && this.#boxes.size > 0;
    this.#suspensions++;
    this.#applyVisibility();
    let resumed = false;
    return {
      wasShowing,
      resume: () => {
        if (resumed) return;
        resumed = true;
        this.#suspensions--;
        this.#applyVisibility();
      },
    };
  }

  /** Removes the host and every listener. The overlay can be shown again afterwards. */
  destroy(): void {
    this.clear();
    this.#batch.cancel();
    this.#mounted?.host.remove();
    this.#mounted = null;
  }

  #replace(layer: BoxLayer, groups: readonly OverlayGroup[]) {
    this.#removeLayer(layer);
    if (groups.length > 0) {
      const boxes = this.#createBoxes(layer, groups);
      this.#boxes.set(layer, boxes);
      this.#measure(boxes, 'show', true);
    }
    this.#syncWatching();
  }

  #removeLayer(layer: BoxLayer) {
    for (const box of this.#boxes.get(layer) ?? []) box.element.remove();
    this.#boxes.delete(layer);
  }

  #createBoxes(layer: BoxLayer, groups: readonly OverlayGroup[]): Box[] {
    const { layers } = this.#mount();
    const boxes: Box[] = [];
    const fragment = this.document.createDocumentFragment();
    groups.forEach(({ colour, sources }, group) => {
      sources.forEach((source, index) => {
        const element = this.document.createElement('div');
        element.className = 'box';
        element.hidden = true; // until measured
        element.dataset.layer = layer;
        element.dataset.group = String(group);
        element.dataset.index = String(index);
        element.style.setProperty('--c', colour);
        let badge: HTMLSpanElement | null = null;
        if (NUMBERED[layer]) {
          badge = this.document.createElement('span');
          badge.className = 'badge';
          badge.textContent = String(index + 1);
          element.append(badge);
        }
        fragment.append(element);
        boxes.push({ source, element, badge, target: null, positioning: 'flow' });
      });
    });
    layers.document.append(fragment);
    return boxes;
  }

  #mount(): Mounted {
    if (this.#mounted) return this.#mounted;
    const host = this.document.createElement(OVERLAY_HOST_TAG);
    for (const [property, value] of Object.entries(HOST_STYLE))
      host.style.setProperty(property, value, 'important');
    const shadow = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(OVERLAY_CSS);
    shadow.adoptedStyleSheets = [tokensStyleSheet(), sheet];
    const layer = (kind: LayerKind) => {
      const element = this.document.createElement('div');
      element.className = 'layer';
      element.dataset.kind = kind;
      shadow.append(element);
      return element;
    };
    const layers = { document: layer('document'), viewport: layer('viewport') };
    // Under <html>, not <body>: body is often a flex or grid container, or replaced wholesale by SPAs.
    this.document.documentElement.append(host);
    this.#mounted = { host, layers };
    this.#applyVisibility(); // mounted mid-capture, it starts hidden
    return this.#mounted;
  }

  #applyVisibility() {
    const host = this.#mounted?.host;
    if (!host) return;
    host.style.setProperty('visibility', this.#suspensions > 0 ? 'hidden' : 'visible', 'important');
  }

  #flush(stale: StaleBoxes) {
    const all = [...this.#boxes.values()].flat();
    if (stale.all) {
      this.#measure(all, 'layout', true);
      return;
    }
    const moved = all.filter(({ target, positioning }) => {
      if (!target) return false;
      if (stale.windowScrolled && movesOnWindowScroll(positioning)) return true;
      for (const container of stale.containers) {
        if (isInsideContainer(target, container, composedParent)) return true;
      }
      return false;
    });
    if (moved.length > 0) this.#measure(moved, 'scroll', false);
  }

  /**
   * One pass: every read (layer origins, element rects, styles), then every
   * write. `reclassify` re-reads positioning, which only layout changes can alter.
   */
  #measure(boxes: readonly Box[], reason: 'show' | 'layout' | 'scroll', reclassify: boolean) {
    const mounted = this.#mounted;
    if (!mounted || boxes.length === 0) return;
    const start = performance.now();
    let classify: ((element: Element) => Positioning) | null = null;

    const origins: LayerOrigins = {
      document: mounted.layers.document.getBoundingClientRect(),
      viewport: mounted.layers.viewport.getBoundingClientRect(),
    };
    const rects = boxes.map((box): ViewportBox | null => {
      const target = box.source();
      const changed = target !== box.target;
      box.target = target;
      if (!target) return null;
      if (reclassify || changed) box.positioning = (classify ??= createPositioningResolver())(target);
      return target.getBoundingClientRect();
    });

    boxes.forEach((box, index) => {
      this.#place(mounted, box, rects[index] ?? null, origins);
    });

    performance.clearMeasures(OVERLAY_MEASURE_ENTRY);
    performance.measure(OVERLAY_MEASURE_ENTRY, { start, detail: { boxes: boxes.length, reason } });
  }

  #place({ layers }: Mounted, box: Box, rect: ViewportBox | null, origins: LayerOrigins) {
    // An element with no box (removed, display: none) gets no outline rather than a stale one.
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      box.element.hidden = true;
      return;
    }
    const { layer, x, y, width, height } = placeBox(rect, box.positioning, origins);
    if (box.element.parentNode !== layers[layer]) layers[layer].append(box.element);
    box.element.hidden = false;
    const { style } = box.element;
    style.transform = `translate(${x}px, ${y}px)`;
    style.width = `${width}px`;
    style.height = `${height}px`;
    box.badge?.toggleAttribute('data-inside', y < BADGE_HEIGHT_PX);
  }

  /** Listens for what moves boxes only while there are boxes, so an idle overlay costs the page nothing. */
  #syncWatching() {
    const hasBoxes = this.#boxes.size > 0;
    if (hasBoxes && !this.#stopWatching) this.#stopWatching = this.#watch();
    if (!hasBoxes && this.#stopWatching) {
      this.#stopWatching();
      this.#stopWatching = null;
      this.#batch.cancel();
    }
  }

  #watch(): () => void {
    const { document } = this;
    const view = document.defaultView;
    const batch = this.#batch;
    const roots = [...(this.options.shadowRoots?.() ?? [])];

    // Scroll events do not bubble, but a capture listener on the document sees them all.
    const onScroll = (event: Event) => {
      if (event.target instanceof Element) batch.containerScrolled(event.target);
      else batch.windowScrolled();
    };
    const onResize = () => {
      batch.invalidateAll();
    };
    const listen = { capture: true, passive: true } as const;
    document.addEventListener('scroll', onScroll, listen);
    for (const root of roots) root.addEventListener('scroll', onScroll, listen);
    view?.addEventListener('resize', onResize);

    // The overlay's own boxes live in its closed shadow root, which these never see.
    const mutations = new MutationObserver(onResize);
    const watched: MutationObserverInit = {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    };
    mutations.observe(document, watched);
    for (const root of roots) mutations.observe(root, watched);
    // Layout can shift without a mutation: images and fonts loading, media queries.
    const resizes = new ResizeObserver(onResize);
    resizes.observe(document.documentElement);
    // lib.dom types body as always there; it is null in a document without one (an SVG or XML page).
    const body = document.body as HTMLElement | null;
    if (body) resizes.observe(body);

    return () => {
      document.removeEventListener('scroll', onScroll, listen);
      for (const root of roots) root.removeEventListener('scroll', onScroll, listen);
      view?.removeEventListener('resize', onResize);
      mutations.disconnect();
      resizes.disconnect();
    };
  }
}
