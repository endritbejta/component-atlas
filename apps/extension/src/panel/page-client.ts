import { callOperation } from '@component-atlas/messaging';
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
  type CaptureFrame,
  type CaptureLease,
  type DocumentRect,
  type HighlightGroup,
  type HighlightLayer,
  type HighlightResult,
  type PageChange,
  type ViewportChange,
} from '@component-atlas/schema';
import type { PageConnection } from './page-connection';
import type { CapturePage } from './thumbnails/capturer';

/**
 * The page operations of one scan, with its scan id filled in. Node ids are
 * the snapshot's; every call rejects with `stale_scan` once the page has a
 * newer scan, and with `internal` once the connection is gone.
 */
export class PageClient implements CapturePage {
  constructor(
    private readonly connection: PageConnection,
    readonly scanId: string,
  ) {}

  get connected(): boolean {
    return !this.connection.closed;
  }

  /** The scanned tab: thumbnails are captured from it. */
  get tabId(): number {
    return this.connection.tabId;
  }

  highlight(layer: HighlightLayer, groups: HighlightGroup[]): Promise<HighlightResult> {
    return callOperation(this.connection.transport, highlightOperation, {
      scanId: this.scanId,
      layer,
      groups,
    });
  }

  async clear(layer?: HighlightLayer): Promise<void> {
    await callOperation(this.connection.transport, highlightClearOperation, layer ? { layer } : {});
  }

  /** @throws OperationError `not_on_page` when the instance is gone */
  async scrollTo(node: number, colour: string): Promise<DocumentRect> {
    const { rect } = await callOperation(this.connection.transport, scrollToOperation, {
      scanId: this.scanId,
      node,
      colour,
    });
    return rect;
  }

  /** One rect per node, in order; null for nodes no longer on the page. */
  async measure(nodes: number[]): Promise<(DocumentRect | null)[]> {
    const { rects } = await callOperation(this.connection.transport, measureOperation, {
      scanId: this.scanId,
      nodes,
    });
    return rects;
  }

  /** Measures candidate instances for a thumbnail capture; one entry per node, null when gone. */
  captureFrame(nodes: number[]): Promise<CaptureFrame> {
    return callOperation(this.connection.transport, captureFrameOperation, { scanId: this.scanId, nodes });
  }

  /** Hides the overlay for a capture; answers once that has been painted. */
  hideOverlay(): Promise<CaptureLease> {
    return callOperation(this.connection.transport, captureHideOperation, {});
  }

  async releaseOverlay(lease: string): Promise<void> {
    await callOperation(this.connection.transport, captureReleaseOperation, { lease });
  }

  /** Scrolls the window instantly; resolves with the offsets the page took, once painted there. */
  scrollWindow(x: number, y: number): Promise<{ x: number; y: number }> {
    return callOperation(this.connection.transport, scrollWindowOperation, { x, y });
  }

  /** Calls `onChange` when scrolling or resizing settles, or the tab is shown, until `signal` aborts. */
  watchViewport(onChange: (change: ViewportChange) => void, signal: AbortSignal): Promise<unknown> {
    return callOperation(
      this.connection.transport,
      viewportChangedOperation,
      {},
      { onProgress: onChange, signal },
    );
  }

  /** Calls `onChange` whenever the share of changed nodes moves, until `signal` aborts. */
  watchChanges(onChange: (change: PageChange) => void, signal: AbortSignal): Promise<unknown> {
    return callOperation(
      this.connection.transport,
      pageChangedOperation,
      { scanId: this.scanId },
      { onProgress: onChange, signal },
    );
  }
}
