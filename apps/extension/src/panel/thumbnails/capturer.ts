import type { CaptureFrame, CaptureLease, FrameInstance, Obstruction } from '@component-atlas/schema';
import type { NewThumbnail } from '@component-atlas/storage';
import { THUMBNAIL_ENCODING } from '../../config';
import { nextStop, type ScrollTarget } from './capture-plan';
import { capturedArea, fitWithin, pixelCrop } from './crop';
import { CaptureError, isCaptureError } from './errors';
import type { DecodedCapture } from './image-codec';
import type { RateLimiter } from './rate-limiter';
import { chooseRepresentative, type Choice, type SelectionRules } from './representative';
import type { CaptureSubject } from './subjects';

/** What the capturer needs of the scanned page; PageClient provides it. */
export interface CapturePage {
  readonly tabId: number;
  captureFrame(nodes: number[]): Promise<CaptureFrame>;
  hideOverlay(): Promise<CaptureLease>;
  releaseOverlay(lease: string): Promise<void>;
  scrollWindow(x: number, y: number): Promise<{ x: number; y: number }>;
}

export interface CapturerOptions {
  readonly page: CapturePage;
  readonly captureTab: (tabId: number) => Promise<Blob>;
  readonly decode: (image: Blob) => Promise<DecodedCapture>;
  /** Shared by every capture of the panel: Chrome's rate is per extension. */
  readonly limiter: RateLimiter;
  readonly rules: SelectionRules;
  readonly maxDimensionPx: number;
  readonly captureAll: { readonly maxStops: number; readonly targetTopRatio: number };
  readonly now: () => number;
}

/** Why a subject got no thumbnail in a pass, when it is not just waiting to be scrolled to. */
export type PassGap = 'not_on_page' | 'not_visible';

export interface PassResult {
  readonly frame: CaptureFrame;
  /** The frame's measurement of each candidate, by node: null for one no longer on the page. */
  readonly instances: ReadonlyMap<number, FrameInstance | null>;
  readonly captured: readonly NewThumbnail[];
  /** Subjects that cannot be captured on this page as it is, by key. */
  readonly gaps: ReadonlyMap<string, PassGap>;
}

export interface CaptureAllProgress {
  /** Subjects done: captured, or found impossible. */
  readonly done: number;
  readonly total: number;
  /** Thumbnails taken at this stop. */
  readonly captured: readonly NewThumbnail[];
}

export interface CaptureAllResult {
  /** Subjects no stop could capture whole, by key. */
  readonly unreachable: readonly string[];
  /**
   * The last obstruction seen on an in-view instance of each unreachable
   * subject; a subject never seen obstructed (never in view, say) has none.
   */
  readonly obstructions: ReadonlyMap<string, Obstruction>;
}

const GAP_OF_CHOICE: Partial<Record<Choice['kind'], PassGap>> = {
  gone: 'not_on_page',
  unusable: 'not_visible',
};

/**
 * Takes thumbnails of a scanned page: measures the candidates, picks each
 * subject's representative, captures the visible tab once (overlay hidden,
 * within the capture rate) and crops every thumbnail out of that one image.
 * It never scrolls the page, except in `captureAll`, which restores the
 * scroll position when it ends, however it ends.
 */
export class ThumbnailCapturer {
  constructor(private readonly options: CapturerOptions) {}

  /** One capture of what is in view now, for every subject that has an instance there. */
  async pass(subjects: readonly CaptureSubject[], signal?: AbortSignal): Promise<PassResult> {
    const { page, rules } = this.options;
    const nodes = [...new Set(subjects.flatMap(({ candidates }) => candidates.map(({ node }) => node)))];
    const frame = await page.captureFrame(nodes);
    const instances = new Map(nodes.map((node, index) => [node, frame.instances[index] ?? null]));
    const choose = (subject: CaptureSubject, area: { width: number; height: number }) =>
      chooseRepresentative(subject, instances, frame.viewport, area, rules);

    // Judged against the viewport first: with nothing to take, no capture is spent and the overlay never blinks.
    const gaps = new Map<string, PassGap>();
    let anyInView = false;
    for (const subject of subjects) {
      const choice = choose(subject, frame.viewport);
      const gap = GAP_OF_CHOICE[choice.kind];
      if (gap) gaps.set(subject.key, gap);
      anyInView ||= choice.kind === 'capture';
    }
    if (!anyInView) return { frame, instances, captured: [], gaps };

    const image = await this.options.limiter.run(() => this.#captureAsMeasured(frame), signal);
    const decoded = await this.options.decode(image);
    try {
      const area = capturedArea(frame.viewport, decoded);
      const captured: NewThumbnail[] = [];
      for (const subject of subjects) {
        const choice = choose(subject, area);
        if (choice.kind !== 'capture') continue;
        const thumbnail = await this.#crop(decoded, frame, choice);
        if (thumbnail) captured.push(thumbnail);
      }
      return { frame, instances, captured, gaps };
    } finally {
      decoded.close();
    }
  }

  /**
   * Scrolls the page to every subject not yet captured, top to bottom,
   * capturing at each stop, then scrolls back to where the user was. A
   * subject whose stop still could not capture it whole (covered, clipped,
   * fixed out of view) is unreachable and not tried again.
   */
  async captureAll(
    subjects: readonly CaptureSubject[],
    onProgress: (progress: CaptureAllProgress) => void,
    signal: AbortSignal,
  ): Promise<CaptureAllResult> {
    const { page, captureAll } = this.options;
    let pending = [...subjects];
    const total = pending.length;
    const tried = new Set<string>();
    const obstructions = new Map<string, Obstruction>();
    let origin: { x: number; y: number } | null = null;
    try {
      for (let stop = 0; stop < captureAll.maxStops && pending.length > 0; stop++) {
        signal.throwIfAborted();
        let result: PassResult;
        try {
          result = await this.pass(pending, signal);
        } catch (error) {
          // The user scrolled while it measured: measure again where the page is now.
          if (isCaptureError(error) && error.code === 'moved') continue;
          throw error;
        }
        const { viewport } = result.frame;
        origin ??= { x: viewport.scrollX, y: viewport.scrollY };
        const taken = new Set(result.captured.map(({ atomId }) => atomId));
        pending = pending.filter(
          (subject) => !result.gaps.has(subject.key) && !subject.atoms.some((atom) => taken.has(atom)),
        );
        onProgress({ done: total - pending.length, total, captured: result.captured });
        for (const subject of pending) {
          const obstruction = obstructionOf(subject, result.instances);
          if (obstruction) obstructions.set(subject.key, obstruction);
        }

        const targets = pending.flatMap((subject) => {
          const target = tried.has(subject.key)
            ? null
            : scrollTarget(subject, result.instances, this.options.rules);
          return target ? [target] : [];
        });
        const next = nextStop(targets, viewport, captureAll.targetTopRatio);
        if (!next) break;
        tried.add(next.key);
        await page.scrollWindow(next.x, next.y);
      }
    } finally {
      if (origin) await page.scrollWindow(origin.x, origin.y).catch(() => undefined); // the page may be gone
    }
    return {
      unreachable: pending.map(({ key }) => key),
      obstructions: new Map(
        pending.flatMap(({ key }) => {
          const obstruction = obstructions.get(key);
          return obstruction ? [[key, obstruction] as const] : [];
        }),
      ),
    };
  }

  /** Captures the tab with the overlay hidden, provided the page has not scrolled since it was measured. */
  async #captureAsMeasured(frame: CaptureFrame): Promise<Blob> {
    const { page, captureTab } = this.options;
    const { lease, scrollX, scrollY } = await page.hideOverlay();
    try {
      if (scrollX !== frame.viewport.scrollX || scrollY !== frame.viewport.scrollY)
        throw new CaptureError('moved', 'The page scrolled while it was being measured.');
      return await captureTab(page.tabId);
    } finally {
      page.releaseOverlay(lease).catch(() => undefined); // the lease expires on its own if the page is gone
    }
  }

  async #crop(
    decoded: DecodedCapture,
    frame: CaptureFrame,
    choice: Extract<Choice, { kind: 'capture' }>,
  ): Promise<NewThumbnail | null> {
    const rect = pixelCrop(choice.box, frame.viewport.pixelRatio, decoded);
    if (!rect) return null;
    const size = fitWithin(rect, this.options.maxDimensionPx);
    return {
      atomId: choice.candidate.atomId,
      node: choice.candidate.node,
      width: size.width,
      height: size.height,
      partial: choice.partial,
      mime: THUMBNAIL_ENCODING.mime,
      data: await decoded.crop(rect, size),
      capturedAt: Math.round(this.options.now()),
    };
  }
}

/**
 * Where to scroll for a subject: its first usable candidate on the page. A
 * fixed one in view stays in view wherever the page scrolls, so scrolling
 * cannot help it. The page classifies only instances in view, so a fixed one
 * out of view looks like any other: it costs one stop, then counts as tried.
 */
function scrollTarget(
  subject: CaptureSubject,
  instances: ReadonlyMap<number, FrameInstance | null>,
  { minSidePx }: SelectionRules,
): ScrollTarget | null {
  for (const { node } of subject.candidates) {
    const instance = instances.get(node);
    if (!instance) continue;
    const [, , width, height] = instance.rect;
    if (width >= minSidePx && height >= minSidePx && instance.view?.positioning !== 'fixed')
      return { key: subject.key, rect: instance.rect };
  }
  return null;
}

/** What obstructs the first of a subject's candidates that is in view and obstructed; null when none is. */
function obstructionOf(
  subject: CaptureSubject,
  instances: ReadonlyMap<number, FrameInstance | null>,
): Obstruction | null {
  for (const { node } of subject.candidates) {
    const obstruction = instances.get(node)?.view?.obstruction;
    if (obstruction) return obstruction;
  }
  return null;
}
