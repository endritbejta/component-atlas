import type { ThumbnailRecord } from '@component-atlas/schema';
import type { NewThumbnail, SavedThumbnails } from '@component-atlas/storage';
import { reportCaptureAll, type CaptureAllReport } from './capture-all-report';
import type { ThumbnailCapturer } from './capturer';
import { gapOf, isCaptureError, type ThumbnailGap } from './errors';
import type { CaptureSubject } from './subjects';

/** A thumbnail the panel holds: stored, or captured in this panel. */
export type ThumbnailImage = Omit<ThumbnailRecord, 'scanId'>;

/** Gaps that stop every capture on the page, rather than one subject's. */
const BLOCKING_GAPS = [
  'tab_hidden',
  'no_access',
  'page_gone',
  'failed',
] as const satisfies readonly ThumbnailGap[];
export type BlockingGap = (typeof BLOCKING_GAPS)[number];

const isBlocking = (gap: ThumbnailGap): gap is BlockingGap =>
  (BLOCKING_GAPS as readonly ThumbnailGap[]).includes(gap);

export interface ThumbnailState {
  /** By atom id. */
  readonly images: ReadonlyMap<string, ThumbnailImage>;
  /** Subjects that cannot be captured as the page is, by subject key. */
  readonly gaps: ReadonlyMap<string, Extract<ThumbnailGap, 'not_on_page' | 'not_visible'>>;
  /** Set while captures fail for the whole page; cleared by the next pass that works. */
  readonly blocked: BlockingGap | null;
  /** While "Capture all" runs. */
  readonly progress: { readonly done: number; readonly total: number } | null;
  /**
   * How the last "Capture all" that ran to its end went, until a later capture
   * takes a thumbnail: a page left under a dialog or banner ends it with every
   * thumbnail missing, which the panel must say rather than leave blank boxes.
   */
  readonly captureAllReport: CaptureAllReport | null;
  /** Why thumbnails were not saved, in words; they are still shown. */
  readonly storageNote: string | null;
}

export interface ThumbnailSessionOptions {
  /** Null for a scan that is only shown, never captured: a saved one. */
  readonly capturer: ThumbnailCapturer | null;
  /** Saves new thumbnails with the scan; null when the scan is not in the history. Resolves null if it never will be. */
  readonly persist: ((thumbnails: readonly NewThumbnail[]) => Promise<SavedThumbnails | null>) | null;
  /** Whether the page connection is still open: a failure with it closed means the page is gone. */
  readonly pageConnected: () => boolean;
  readonly describeStorageError: (error: unknown) => string;
}

const EMPTY: ThumbnailState = {
  images: new Map(),
  gaps: new Map(),
  blocked: null,
  progress: null,
  captureAllReport: null,
  storageNote: null,
};

/**
 * The thumbnails of one scan in the panel: those stored with it, those
 * captured since, and why the rest are missing. It runs one capture at a time:
 * a pass asked for while one runs runs once more after it, and none runs
 * during "Capture all". New thumbnails are saved in order, after the scan.
 *
 * React reads it through `subscribe`/`getState`. `start` begins capturing
 * and returns its stop; it may start again after that (React's StrictMode
 * does), and the state it has carries over.
 */
export class ThumbnailSession {
  #state: ThumbnailState = EMPTY;
  readonly #listeners = new Set<() => void>();
  #subjects: readonly CaptureSubject[] = [];
  #active = false;
  #passing: Promise<void> | null = null;
  #passAgain = false;
  #captureAll: AbortController | null = null;
  #saving: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: ThumbnailSessionOptions) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  readonly getState = (): ThumbnailState => this.#state;

  get canCapture(): boolean {
    return this.options.capturer !== null && this.#state.blocked !== 'page_gone';
  }

  /** Begins capturing what comes into view. */
  start(): () => void {
    this.#active = true;
    this.requestPass();
    return () => {
      this.#active = false;
      this.cancelCaptureAll();
    };
  }

  /** What to capture: every listed component's variants. Changes with the user's overrides. */
  setSubjects(subjects: readonly CaptureSubject[]): void {
    this.#subjects = subjects;
  }

  /** Thumbnails stored with the scan. A thumbnail captured meanwhile wins over a stored one of its atom. */
  showStored(records: readonly ThumbnailRecord[]): void {
    const images = new Map(this.#state.images);
    for (const record of records) if (!images.has(record.atomId)) images.set(record.atomId, imageOf(record));
    this.#update({ images });
  }

  noteStorageError(error: unknown): void {
    this.#update({ storageNote: this.options.describeStorageError(error) });
  }

  /** The page closed: nothing more can be captured from it. */
  pageGone(): void {
    this.cancelCaptureAll();
    this.#update({ blocked: 'page_gone' });
  }

  /** Captures what is in view now, unless "Capture all" is at work. Never rejects. */
  requestPass(): void {
    if (!this.#active || !this.canCapture || this.#captureAll) return;
    if (this.#passing) {
      this.#passAgain = true;
      return;
    }
    this.#passing = this.#runPasses().finally(() => {
      this.#passing = null;
    });
  }

  /** Scrolls the page to capture every subject still missing, then back. Never rejects. */
  async captureAll(): Promise<void> {
    const { capturer } = this.options;
    if (!capturer || !this.#active || !this.canCapture || this.#captureAll) return;
    const controller = new AbortController();
    this.#captureAll = controller;
    try {
      await this.#passing; // one capture at a time
      const pending = this.#pending();
      this.#update({ progress: { done: 0, total: pending.length }, captureAllReport: null });
      const result = await capturer.captureAll(
        pending,
        ({ done, total, captured }) => {
          this.#update({ progress: { done, total }, blocked: null });
          this.#add(captured);
        },
        controller.signal,
      );
      const gaps = new Map(this.#state.gaps);
      for (const key of result.unreachable) gaps.set(key, 'not_visible');
      this.#update({ gaps, captureAllReport: reportCaptureAll(pending.length, result) });
    } catch (error) {
      if (!controller.signal.aborted) this.#fail(error);
    } finally {
      if (this.#captureAll === controller) this.#captureAll = null;
      this.#update({ progress: null });
    }
  }

  cancelCaptureAll(): void {
    this.#captureAll?.abort();
  }

  async #runPasses(): Promise<void> {
    const { capturer } = this.options;
    for (;;) {
      this.#passAgain = false;
      const pending = this.#pending();
      if (!capturer || pending.length === 0) return;
      try {
        const { captured, gaps } = await capturer.pass(pending);
        this.#updateGaps(pending, gaps);
        // Something new came into view (a dialog closed, say): the report no longer describes the page.
        this.#update(captured.length > 0 ? { blocked: null, captureAllReport: null } : { blocked: null });
        this.#add(captured);
      } catch (error) {
        this.#fail(error);
      }
      if (!this.#askedAgain()) return;
    }
  }

  /** Whether another pass was asked for while one ran, and may still run. */
  #askedAgain(): boolean {
    return this.#passAgain && this.#active && this.canCapture;
  }

  /** Subjects with no thumbnail among their atoms yet. */
  #pending(): CaptureSubject[] {
    const { images } = this.#state;
    return this.#subjects.filter(({ atoms }) => !atoms.some((atom) => images.has(atom)));
  }

  /** A pass's verdicts replace the earlier ones for the subjects it judged; "Capture all" keeps its own. */
  #updateGaps(judged: readonly CaptureSubject[], found: ThumbnailState['gaps']) {
    const gaps = new Map(this.#state.gaps);
    for (const { key } of judged) {
      const gap = found.get(key);
      if (gap) gaps.set(key, gap);
      else if (gaps.get(key) === 'not_on_page') gaps.delete(key);
    }
    this.#update({ gaps });
  }

  #add(captured: readonly NewThumbnail[]) {
    if (captured.length === 0) return;
    const images = new Map(this.#state.images);
    for (const thumbnail of captured) images.set(thumbnail.atomId, thumbnail);
    this.#update({ images });
    this.#save(captured);
  }

  /** Saves in capture order, each batch after the one before. */
  #save(thumbnails: readonly NewThumbnail[]) {
    const { persist } = this.options;
    if (!persist) return;
    this.#saving = this.#saving
      .then(() => persist(thumbnails))
      .then(
        (saved) => {
          if (saved && saved.overBudget.length > 0)
            this.#update({
              storageNote: `${saved.overBudget.length} thumbnails are over this scan's storage budget: shown here, not saved.`,
            });
        },
        (error: unknown) => {
          this.noteStorageError(error);
        },
      );
  }

  #fail(error: unknown) {
    if (isCaptureError(error)) {
      // `moved` maps to `pending`: the page scrolled under the capture, and the next pass retries.
      const gap = gapOf(error.code);
      if (isBlocking(gap)) this.#update({ blocked: gap });
      return;
    }
    // A page operation that failed: the connection closed (navigation, reload), or the page was rescanned.
    this.#update({ blocked: this.options.pageConnected() ? 'failed' : 'page_gone' });
  }

  #update(change: Partial<ThumbnailState>) {
    this.#state = { ...this.#state, ...change };
    for (const listener of [...this.#listeners]) listener();
  }
}

/** A stored record as the panel holds it: the scan id is the session's own. */
const imageOf = ({
  atomId,
  node,
  width,
  height,
  partial,
  mime,
  data,
  capturedAt,
}: ThumbnailRecord): ThumbnailImage => ({
  atomId,
  node,
  width,
  height,
  partial,
  mime,
  data,
  capturedAt,
});
