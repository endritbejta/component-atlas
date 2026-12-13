import type { ThumbnailRecord } from '@component-atlas/schema';
import type { NewThumbnail, SavedThumbnails } from '@component-atlas/storage';
import { describe, expect, it, vi } from 'vitest';
import type { PassResult, ThumbnailCapturer } from './capturer';
import { CaptureError } from './errors';
import type { CaptureSubject } from './subjects';
import { ThumbnailSession, type ThumbnailSessionOptions } from './thumbnail-session';

const thumbnail = (atomId: string): NewThumbnail => ({
  atomId,
  node: 1,
  width: 10,
  height: 10,
  partial: false,
  mime: 'image/webp',
  data: new Uint8Array([1]),
  capturedAt: 0,
});

const subject = (key: string): CaptureSubject => ({
  key,
  componentId: key,
  atoms: [key],
  candidates: [{ node: 1, atomId: key }],
});

const passResult = (captured: NewThumbnail[], gaps: PassResult['gaps'] = new Map()): PassResult => ({
  frame: {
    viewport: {
      scrollX: 0,
      scrollY: 0,
      width: 1,
      height: 1,
      pixelRatio: 1,
      documentWidth: 1,
      documentHeight: 1,
    },
    instances: [],
  },
  instances: new Map(),
  captured,
  gaps,
});

/** Resolves once queued promise callbacks have run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function session(capturer: Partial<ThumbnailCapturer>, options: Partial<ThumbnailSessionOptions> = {}) {
  const created = new ThumbnailSession({
    capturer: capturer as ThumbnailCapturer,
    persist: null,
    pageConnected: () => true,
    describeStorageError: (error) => (error instanceof Error ? error.message : String(error)),
    ...options,
  });
  return created;
}

describe('ThumbnailSession', () => {
  it('captures on start, then only what is still missing', async () => {
    const pass = vi
      .fn<ThumbnailCapturer['pass']>()
      .mockResolvedValueOnce(passResult([thumbnail('a')]))
      .mockResolvedValue(passResult([]));
    const thumbnails = session({ pass });
    thumbnails.setSubjects([subject('a'), subject('b')]);
    thumbnails.start();
    await settle();
    thumbnails.requestPass();
    await settle();

    expect(pass.mock.calls.map(([subjects]) => subjects.map(({ key }) => key))).toEqual([['a', 'b'], ['b']]);
    expect([...thumbnails.getState().images.keys()]).toEqual(['a']);
  });

  it('runs one pass at a time, and one more for every request made meanwhile', async () => {
    let finish: (result: PassResult) => void = () => undefined;
    const pass = vi.fn<ThumbnailCapturer['pass']>(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const thumbnails = session({ pass });
    thumbnails.setSubjects([subject('a')]);
    thumbnails.start();
    thumbnails.requestPass();
    thumbnails.requestPass();
    expect(pass).toHaveBeenCalledTimes(1);
    finish(passResult([]));
    await settle();
    expect(pass).toHaveBeenCalledTimes(2);
  });

  it('blocks every placeholder with the reason a capture failed, until a pass works again', async () => {
    const pass = vi
      .fn<ThumbnailCapturer['pass']>()
      .mockRejectedValueOnce(new CaptureError('no_access', 'refused'))
      .mockResolvedValue(passResult([]));
    const thumbnails = session({ pass });
    thumbnails.setSubjects([subject('a')]);
    thumbnails.start();
    await settle();
    expect(thumbnails.getState().blocked).toBe('no_access');
    thumbnails.requestPass();
    await settle();
    expect(thumbnails.getState().blocked).toBeNull();
  });

  it('takes a failed page operation for a gone page once the connection is closed', async () => {
    let connected = true;
    const pass = vi.fn<ThumbnailCapturer['pass']>().mockRejectedValue(new Error('port closed'));
    const thumbnails = session({ pass }, { pageConnected: () => connected });
    thumbnails.setSubjects([subject('a')]);
    thumbnails.start();
    await settle();
    expect(thumbnails.getState().blocked).toBe('failed');
    connected = false;
    thumbnails.requestPass();
    await settle();
    expect(thumbnails.getState().blocked).toBe('page_gone');
    expect(thumbnails.canCapture).toBe(false);
  });

  it('saves new thumbnails in capture order and says when some were over budget', async () => {
    const pass = vi
      .fn<ThumbnailCapturer['pass']>()
      .mockResolvedValueOnce(passResult([thumbnail('a')]))
      .mockResolvedValueOnce(passResult([thumbnail('b')]));
    const saved: string[][] = [];
    const persist = (batch: readonly NewThumbnail[]): Promise<SavedThumbnails> => {
      saved.push(batch.map(({ atomId }) => atomId));
      return Promise.resolve({ saved: [], overBudget: batch.map(({ atomId }) => atomId), evicted: [] });
    };
    const thumbnails = session({ pass }, { persist });
    thumbnails.setSubjects([subject('a'), subject('b')]);
    thumbnails.start();
    await settle();
    thumbnails.requestPass();
    await settle();
    expect(saved).toEqual([['a'], ['b']]);
    expect(thumbnails.getState().storageNote).toMatch(/over this scan's storage budget/);
  });

  it('keeps a captured thumbnail over a stored one of the same atom', () => {
    const thumbnails = session({}, { capturer: null });
    const stored = { ...thumbnail('a'), node: 99, scanId: 's' } satisfies ThumbnailRecord;
    thumbnails.showStored([stored]);
    expect(thumbnails.getState().images.get('a')?.node).toBe(99);
    expect(thumbnails.getState().images.get('a')).not.toHaveProperty('scanId');
    expect(thumbnails.canCapture).toBe(false);
  });

  it('marks what "Capture all" could not reach, and runs no pass meanwhile', async () => {
    let finishAll: () => void = () => undefined;
    const pass = vi.fn<ThumbnailCapturer['pass']>().mockResolvedValue(passResult([]));
    const captureAll = vi.fn<ThumbnailCapturer['captureAll']>(async (_subjects, onProgress) => {
      onProgress({ done: 1, total: 2, captured: [thumbnail('a')] });
      await new Promise<void>((resolve) => {
        finishAll = resolve;
      });
      return { unreachable: ['b'], obstructions: new Map() };
    });
    const thumbnails = session({ pass, captureAll });
    thumbnails.setSubjects([subject('a'), subject('b')]);
    thumbnails.start();
    await settle();
    const running = thumbnails.captureAll();
    await settle();
    expect(thumbnails.getState().progress).toEqual({ done: 1, total: 2 });
    thumbnails.requestPass();
    expect(pass).toHaveBeenCalledTimes(1);
    finishAll();
    await running;
    const state = thumbnails.getState();
    expect(state.progress).toBeNull();
    expect(state.gaps.get('b')).toBe('not_visible');
    expect(state.images.has('a')).toBe(true);
  });

  it('reports what a finished "Capture all" left out, until a later capture takes a thumbnail', async () => {
    const pass = vi
      .fn<ThumbnailCapturer['pass']>()
      .mockResolvedValueOnce(passResult([]))
      .mockResolvedValueOnce(passResult([thumbnail('b')]));
    const captureAll = vi
      .fn<ThumbnailCapturer['captureAll']>()
      .mockResolvedValue({ unreachable: ['a', 'b'], obstructions: new Map([['a', 'covered']]) });
    const thumbnails = session({ pass, captureAll });
    thumbnails.setSubjects([subject('a'), subject('b')]);
    thumbnails.start();
    await settle();
    expect(thumbnails.getState().captureAllReport).toBeNull();

    await thumbnails.captureAll();
    expect(thumbnails.getState().captureAllReport).toEqual({
      total: 2,
      unreachable: 2,
      obstructions: { clipped: 0, covered: 1, invisible: 0 },
    });

    // The dialog closed and the page scrolled: what is in view now is captured, and the report goes.
    thumbnails.requestPass();
    await settle();
    expect(thumbnails.getState().images.has('b')).toBe(true);
    expect(thumbnails.getState().captureAllReport).toBeNull();
  });

  it('reports nothing for a "Capture all" that was stopped', async () => {
    const pass = vi.fn<ThumbnailCapturer['pass']>().mockResolvedValue(passResult([]));
    const captureAll = vi.fn<ThumbnailCapturer['captureAll']>(
      (_subjects, _onProgress, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
        }),
    );
    const thumbnails = session({ pass, captureAll });
    thumbnails.setSubjects([subject('a')]);
    thumbnails.start();
    await settle();
    const running = thumbnails.captureAll();
    await settle();
    thumbnails.cancelCaptureAll();
    await running;
    expect(thumbnails.getState().captureAllReport).toBeNull();
  });

  it('stops capturing when the page goes', async () => {
    const pass = vi.fn<ThumbnailCapturer['pass']>().mockResolvedValue(passResult([]));
    const thumbnails = session({ pass });
    thumbnails.setSubjects([subject('a')]);
    thumbnails.start();
    await settle();
    thumbnails.pageGone();
    thumbnails.requestPass();
    await thumbnails.captureAll();
    expect(pass).toHaveBeenCalledTimes(1);
    expect(thumbnails.getState().blocked).toBe('page_gone');
  });
});
