import type { CaptureFrame, CaptureViewport, FrameInstance } from '@component-atlas/schema';
import type { CapturePage } from './capturer';
import type { DecodedCapture } from './image-codec';

/**
 * A page for capturer tests: instances at document rects, a window that
 * scrolls, and a log of what the capturer asked of it. Instances in view
 * are clear unless listed in `obstructed`.
 */
export class FakePage implements CapturePage {
  readonly tabId = 7;
  readonly log: string[] = [];
  scroll = { x: 0, y: 0 };
  /** Scroll offsets the next hideOverlay reports, as if the user scrolled meanwhile. */
  scrollDuringHide: { x: number; y: number } | null = null;
  readonly obstructed = new Map<number, NonNullable<FrameInstance['view']>['obstruction']>();
  readonly fixed = new Set<number>();
  overlayHidden = 0;

  constructor(
    readonly rects: Map<number, [number, number, number, number]>,
    readonly viewport: Omit<CaptureViewport, 'scrollX' | 'scrollY'> = {
      width: 1000,
      height: 800,
      pixelRatio: 2,
      documentWidth: 1000,
      documentHeight: 6000,
    },
  ) {}

  captureFrame(nodes: number[]): Promise<CaptureFrame> {
    this.log.push(`frame@${this.scroll.y}`);
    const { width, height } = this.viewport;
    const instances = nodes.map((node): FrameInstance | null => {
      const rect = this.rects.get(node);
      if (!rect) return null;
      const fixed = this.fixed.has(node);
      const top = fixed ? rect[1] : rect[1] - this.scroll.y;
      const inView = top < height && top + rect[3] > 0 && rect[0] < width && rect[0] + rect[2] > 0;
      const documentRect: FrameInstance['rect'] = fixed
        ? [rect[0], rect[1] + this.scroll.y, rect[2], rect[3]]
        : rect;
      return {
        rect: documentRect,
        view: inView
          ? { positioning: fixed ? 'fixed' : 'flow', obstruction: this.obstructed.get(node) ?? null }
          : null,
      };
    });
    return Promise.resolve({
      viewport: { ...this.viewport, scrollX: this.scroll.x, scrollY: this.scroll.y },
      instances,
    });
  }

  hideOverlay() {
    this.overlayHidden++;
    this.log.push('hide');
    const at = this.scrollDuringHide ?? this.scroll;
    this.scrollDuringHide = null;
    return Promise.resolve({ lease: `lease-${this.overlayHidden}`, scrollX: at.x, scrollY: at.y });
  }

  releaseOverlay(lease: string) {
    this.log.push(`release ${lease}`);
    return Promise.resolve();
  }

  scrollWindow(x: number, y: number) {
    const max = this.viewport.documentHeight - this.viewport.height;
    this.scroll = { x, y: Math.min(max, Math.max(0, y)) };
    this.log.push(`scroll ${this.scroll.y}`);
    return Promise.resolve({ ...this.scroll });
  }
}

/** A decoded capture of the viewport at its pixel ratio; each crop's bytes say what was cut. */
export function fakeDecode(page: FakePage, crops: string[] = []): (image: Blob) => Promise<DecodedCapture> {
  return () =>
    Promise.resolve({
      width: page.viewport.width * page.viewport.pixelRatio,
      height: page.viewport.height * page.viewport.pixelRatio,
      crop: (rect, size) => {
        crops.push(`${rect.x},${rect.y} ${rect.width}x${rect.height} -> ${size.width}x${size.height}`);
        return Promise.resolve(new Uint8Array([1, 2, 3]));
      },
      close: () => undefined,
    });
}
