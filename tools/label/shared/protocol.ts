/**
 * What the labelling server sends the app. Plain types: both sides are in
 * this package and built together, and every write is validated again on the
 * server against the labels schema before it reaches disk.
 */
import type {
  ComponentCategory,
  EvalSplit,
  LabelStatus,
  NameEvidence,
  NameVerdict,
  PageLabels,
  PageReview,
  ReviewItem,
} from '@component-atlas/schema';
import type { Progress } from './review-queue';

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

/** A page opened for review: its labels data, its queue items and the review so far. */
export interface ReviewPageData {
  readonly page: PageData;
  /** The page's review items, as listed in the items file; the app orders them. */
  readonly items: readonly ReviewItem[];
  /** Nodes each item's selector picks (DOM only, never the engine), by item id. */
  readonly itemNodes: Readonly<Record<string, readonly number[]>>;
  /** The stored review, or a fresh one from the current labels, not written until the reviewer acts. */
  readonly review: PageReview;
  /** Whether review.json exists. */
  readonly started: boolean;
  readonly verdicts: readonly NameVerdict[];
}

/** What the review saves: all three files, validated together before any is written. */
export interface ReviewSaveBody {
  readonly labels: PageLabels;
  readonly review: PageReview;
  readonly verdicts: readonly NameVerdict[];
}

export interface ReviewSaveResult {
  /** Files that changed on disk. */
  readonly written: readonly ('labels' | 'review' | 'verdicts')[];
}

/** One page in the review overview. */
export interface ReviewPageSummary {
  readonly slug: string;
  readonly split: EvalSplit | null;
  readonly status: LabelStatus | null;
  readonly started: boolean;
  readonly items: Progress;
  readonly components: Progress;
  /** Name verdicts given / needed; null until the page's labels are reviewed. */
  readonly names: Progress | null;
}

export interface ReviewOverview {
  readonly pages: readonly ReviewPageSummary[];
}

/**
 * A component to add through `add-component`'s rules (`addToLabels`): new, or
 * more instances for one already labelled. Mirrors tools/atlas's
 * `AdditionTarget`, which the browser cannot import.
 */
export type AddTarget =
  | {
      readonly kind: 'new';
      readonly id: string;
      readonly name: string;
      readonly synonyms: readonly string[];
      readonly category: ComponentCategory;
    }
  | { readonly kind: 'extend'; readonly id: string };

export type NodeSource =
  | { readonly kind: 'nodes'; readonly nodes: readonly number[] }
  | { readonly kind: 'selector'; readonly selector: string };

/** Applied to the labels the app holds (unsaved edits included); nothing is written. */
export interface AddComponentBody {
  readonly labels: PageLabels;
  readonly target: AddTarget;
  readonly source: NodeSource;
  readonly notes: string;
}

export interface AddComponentResult {
  readonly labels: PageLabels;
  readonly added: readonly number[];
  /** Boxes of the added nodes, which may be neither candidates nor labelled before. */
  readonly boxes: readonly NodeBox[];
}

export type VerdictResolution = 'accepted' | 'rejected' | 'stale';

/** One High component no label matches, for the name verdict step. */
export interface HighNameCandidate {
  readonly id: string;
  readonly name: string;
  readonly evidence: NameEvidence;
  readonly category: ComponentCategory;
  readonly descriptor: string;
  readonly score: number;
  readonly instances: readonly number[];
  readonly verdict: NameVerdict | null;
  readonly resolution: VerdictResolution | null;
}

/** The name verdict step's data; the server refuses it while the page's labels are a draft. */
export interface NamesData {
  readonly engineVersion: string;
  readonly components: readonly HighNameCandidate[];
  /** Verdicts on components this engine no longer lists. */
  readonly orphaned: readonly NameVerdict[];
  /** Boxes of every instance, some of which are not label candidates. */
  readonly boxes: readonly NodeBox[];
}

export const api = {
  pages: '/api/pages',
  page: (slug: string) => `/api/pages/${encodeURIComponent(slug)}`,
  labels: (slug: string) => `/api/pages/${encodeURIComponent(slug)}/labels`,
  atoms: (slug: string) => `/api/pages/${encodeURIComponent(slug)}/atoms`,
  screenshot: (slug: string) => `/api/pages/${encodeURIComponent(slug)}/screenshot.jpg`,
  reviewOverview: '/api/review',
  review: (slug: string) => `/api/pages/${encodeURIComponent(slug)}/review`,
  addComponent: (slug: string) => `/api/pages/${encodeURIComponent(slug)}/add-component`,
  names: (slug: string) => `/api/pages/${encodeURIComponent(slug)}/names`,
} as const;
