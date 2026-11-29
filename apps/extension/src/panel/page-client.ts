import { callOperation } from '@component-atlas/messaging';
import {
  highlightClearOperation,
  highlightOperation,
  measureOperation,
  pageChangedOperation,
  scrollToOperation,
  type DocumentRect,
  type HighlightGroup,
  type HighlightLayer,
  type HighlightResult,
  type PageChange,
} from '@component-atlas/schema';
import type { PageConnection } from './page-connection';

/**
 * The page operations of one scan, with its scan id filled in. Node ids are
 * the snapshot's; every call rejects with `stale_scan` once the page has a
 * newer scan, and with `internal` once the connection is gone.
 */
export class PageClient {
  constructor(
    private readonly connection: PageConnection,
    readonly scanId: string,
  ) {}

  get connected(): boolean {
    return !this.connection.closed;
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
