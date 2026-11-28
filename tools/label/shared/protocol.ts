/**
 * What the labelling server sends the app. Plain types: both sides are in
 * this package and built together, and every write is validated again on the
 * server against the labels schema before it reaches disk.
 */
import type { EvalSplit, LabelStatus, PageLabels } from '@component-atlas/schema';

export type Rect = readonly [x: number, y: number, width: number, height: number];

export interface PageSummary {
  readonly slug: string;
  readonly url: string;
  /** From the eval corpus manifest; null for pages outside it. */
  readonly split: EvalSplit | null;
  readonly category: string | null;
  /** Null while the page has no labels file. */
  readonly status: LabelStatus | null;
  readonly components: number;
}

/** A node the labeller can point at: a candidate, or a labelled node the engine does not consider. */
export interface NodeBox {
  readonly node: number;
  readonly rect: Rect;
  readonly tag: string;
  readonly classes: readonly string[];
  /** `article(img, div(h3, span[price]), button)`: what the box contains, three levels deep. */
  readonly descriptor: string;
  readonly text: string | null;
  /** Whether the engine's candidate rules keep it; labels may also name nodes they reject. */
  readonly candidate: boolean;
}

export interface PageData {
  readonly slug: string;
  readonly url: string;
  readonly split: EvalSplit | null;
  readonly documentSize: { readonly width: number; readonly height: number };
  /** The screenshot covers the document from the top down to `height` (capture cuts it at 10,000 px). */
  readonly screenshot: { readonly width: number; readonly height: number };
  /** Sorted by area, largest first, so the smallest box under the pointer is the last match. */
  readonly boxes: readonly NodeBox[];
  readonly labels: PageLabels;
  /** False until the page has a labels file on disk. */
  readonly saved: boolean;
}

/** The engine's exact atoms, fetched only when the overlay is switched on. */
export interface AtomOverlay {
  readonly atoms: readonly {
    readonly id: string;
    readonly descriptor: string;
    readonly instances: readonly number[];
  }[];
}

export interface SaveResult {
  readonly sha256: string;
}

export interface ApiError {
  readonly error: string;
}

export const api = {
  pages: '/api/pages',
  page: (slug: string) => `/api/pages/${encodeURIComponent(slug)}`,
  labels: (slug: string) => `/api/pages/${encodeURIComponent(slug)}/labels`,
  atoms: (slug: string) => `/api/pages/${encodeURIComponent(slug)}/atoms`,
  screenshot: (slug: string) => `/api/pages/${encodeURIComponent(slug)}/screenshot.jpg`,
} as const;
