import { expect, type CDPSession, type Page } from '@playwright/test';

/** [x, y, width, height] in viewport CSS px. */
export type Rect = [number, number, number, number];

export interface OverlayBox {
  layer: string;
  group: number;
  index: number;
  colour: string;
  /** Null when the box is hidden (its element is gone or has no box). */
  rect: Rect | null;
}

interface CdpNode {
  nodeId: number;
  nodeName: string;
  attributes?: string[];
  children?: CdpNode[];
  shadowRoots?: CdpNode[];
}

const HOST_TAG = 'COMPONENT-ATLAS-OVERLAY';

/**
 * Reads the overlay from outside, the way DevTools does. Its shadow root is
 * closed, so no page script (and no Playwright locator) can see into it, but
 * CDP's DOM domain can: `pierce` includes closed shadow roots.
 */
export class OverlayProbe {
  private constructor(
    private readonly page: Page,
    private readonly cdp: CDPSession,
  ) {}

  static async attach(page: Page): Promise<OverlayProbe> {
    return new OverlayProbe(page, await page.context().newCDPSession(page));
  }

  /** Every overlay host in the document (there must never be more than one). */
  async hostCount(): Promise<number> {
    const { root } = await this.cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    return findAll(root, (node) => node.nodeName === HOST_TAG).length;
  }

  /** The boxes of one layer, in group then instance order. */
  async boxes(layer: string): Promise<OverlayBox[]> {
    const { root } = await this.cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const [host] = findAll(root, (node) => node.nodeName === HOST_TAG);
    const shadow = host?.shadowRoots?.[0];
    if (!shadow) return [];
    const nodes = findAll(shadow, (node) => attribute(node, 'data-layer') === layer);
    const boxes = await Promise.all(
      nodes.map(async (node): Promise<OverlayBox> => {
        const hidden = attribute(node, 'hidden') !== undefined;
        return {
          layer,
          group: Number(attribute(node, 'data-group')),
          index: Number(attribute(node, 'data-index')),
          colour: /--c:\s*([^;]+)/.exec(attribute(node, 'style') ?? '')?.[1]?.trim() ?? '',
          rect: hidden ? null : await this.#borderBox(node.nodeId),
        };
      }),
    );
    return boxes.sort((a, b) => a.group - b.group || a.index - b.index);
  }

  /** The border box of an element, in viewport CSS px. */
  async #borderBox(nodeId: number): Promise<Rect | null> {
    try {
      const { model } = await this.cdp.send('DOM.getBoxModel', { nodeId });
      const [x1 = 0, y1 = 0, x2 = 0, , , y3 = 0] = model.border;
      return [x1, y1, x2 - x1, y3 - y1];
    } catch {
      return null; // no layout box
    }
  }

  /**
   * Waits until the layer has exactly one visible box per element matching
   * `selector`, each within 1 px of the element's getBoundingClientRect().
   * Boxes are numbered in document order, which is the order of the elements.
   */
  async expectAligned(layer: string, selector: string): Promise<void> {
    await expect
      .poll(async () => {
        const [boxes, elements] = await Promise.all([this.boxes(layer), elementRects(this.page, selector)]);
        const visible = boxes.filter((box) => box.rect);
        if (visible.length !== elements.length)
          return `${visible.length} boxes for ${elements.length} elements`;
        const off = visible.findIndex((box, i) => !within(box.rect, elements[i], 1));
        return off < 0
          ? 'aligned'
          : `box ${off} at ${JSON.stringify(visible[off]?.rect)}, element at ${JSON.stringify(elements[off])}`;
      })
      .toBe('aligned');
  }
}

/** Viewport rects of the elements matching `selector`, in document order; zero-size ones are left out. */
export function elementRects(page: Page, selector: string): Promise<Rect[]> {
  return page.evaluate(
    (css) =>
      [...document.querySelectorAll(css)]
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width > 0 || rect.height > 0)
        .map((rect): [number, number, number, number] => [rect.x, rect.y, rect.width, rect.height]),
    selector,
  );
}

function within(a: Rect | null, b: Rect | undefined, tolerance: number): boolean {
  if (!a || !b) return false;
  return a.every((value, i) => Math.abs(value - (b[i] ?? Number.NaN)) <= tolerance);
}

function findAll(root: CdpNode, match: (node: CdpNode) => boolean): CdpNode[] {
  const found: CdpNode[] = [];
  const visit = (node: CdpNode) => {
    if (match(node)) found.push(node);
    for (const child of node.children ?? []) visit(child);
    for (const shadow of node.shadowRoots ?? []) visit(shadow);
  };
  visit(root);
  return found;
}

function attribute(node: CdpNode, name: string): string | undefined {
  const attributes = node.attributes ?? [];
  for (let i = 0; i < attributes.length; i += 2) {
    if (attributes[i] === name) return attributes[i + 1];
  }
  return undefined;
}
