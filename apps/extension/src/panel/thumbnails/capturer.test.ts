import { describe, expect, it } from 'vitest';
import { ThumbnailCapturer } from './capturer';
import { CaptureError } from './errors';
import { RateLimiter, type Clock } from './rate-limiter';
import type { CaptureSubject } from './subjects';
import { isRateLimited } from './tab-capture';
import { FakePage, fakeDecode } from './testing';

const noWait: Clock = { now: () => 0, sleep: () => Promise.resolve() };

/** One subject per entry: its key and candidate nodes (atom = `atom-<key>`). */
const subjects = (spec: Record<string, number[]>): CaptureSubject[] =>
  Object.entries(spec).map(([key, nodes]) => ({
    key,
    componentId: `component-${key}`,
    atoms: [`atom-${key}`],
    candidates: nodes.map((node) => ({ node, atomId: `atom-${key}` })),
  }));

function setup(
  page: FakePage,
  captureTab: (tabId: number) => Promise<Blob> = () => Promise.resolve(new Blob()),
) {
  const crops: string[] = [];
  const captures: number[] = [];
  const capturer = new ThumbnailCapturer({
    page,
    captureTab: (tabId) => {
      captures.push(page.scroll.y);
      page.log.push('capture');
      return captureTab(tabId);
    },
    decode: fakeDecode(page, crops),
    limiter: new RateLimiter({ maxCalls: 2, perMs: 1000, maxRetries: 3 }, isRateLimited, noWait),
    rules: { minSidePx: 8 },
    maxDimensionPx: 320,
    captureAll: { maxStops: 20, targetTopRatio: 0.25 },
    now: () => 1234,
  });
  return { capturer, crops, captures };
}

describe('ThumbnailCapturer.pass', () => {
  it('captures once, with the overlay hidden, and crops every subject in view out of that image', async () => {
    const page = new FakePage(
      new Map([
        [1, [10, 100, 200, 100]],
        [2, [300, 400, 640, 320]],
        [3, [0, 3000, 100, 100]],
      ]),
    );
    const { capturer, crops } = setup(page);
    const { captured, gaps } = await capturer.pass(subjects({ card: [1], banner: [2], footer: [3] }));

    expect(page.log).toEqual(['frame@0', 'hide', 'capture', 'release lease-1']);
    expect(crops).toEqual(['20,200 400x200 -> 320x160', '600,800 1280x640 -> 320x160']);
    expect(
      captured.map(({ atomId, node, width, height, partial }) => [atomId, node, width, height, partial]),
    ).toEqual([
      ['atom-card', 1, 320, 160, false],
      ['atom-banner', 2, 320, 160, false],
    ]);
    expect(captured[0]).toMatchObject({ mime: 'image/webp', capturedAt: 1234 });
    expect(gaps.size).toBe(0);
  });

  it('spends no capture, and leaves the overlay alone, when nothing can be taken', async () => {
    const page = new FakePage(new Map([[1, [0, 3000, 100, 100]]]));
    const { capturer } = setup(page);
    const { captured, gaps } = await capturer.pass(subjects({ far: [1], gone: [9] }));
    expect(captured).toEqual([]);
    expect(page.log).toEqual(['frame@0']);
    expect([...gaps]).toEqual([['gone', 'not_on_page']]);
  });

  it('reports subjects whose instances are all too small', async () => {
    const page = new FakePage(new Map([[1, [0, 10, 4, 4]]]));
    const { capturer } = setup(page);
    expect([...(await capturer.pass(subjects({ dot: [1] }))).gaps]).toEqual([['dot', 'not_visible']]);
  });

  it('gives up with `moved` if the page scrolled between measuring and capturing, and still shows the overlay again', async () => {
    const page = new FakePage(new Map([[1, [10, 100, 200, 100]]]));
    page.scrollDuringHide = { x: 0, y: 40 };
    const { capturer, captures } = setup(page);
    await expect(capturer.pass(subjects({ card: [1] }))).rejects.toMatchObject({ code: 'moved' });
    expect(captures).toEqual([]);
    expect(page.log.at(-1)).toBe('release lease-1');
  });

  it('retries a capture refused for the rate, and releases the overlay after each attempt', async () => {
    const page = new FakePage(new Map([[1, [10, 100, 200, 100]]]));
    let refusals = 2;
    const { capturer } = setup(page, () =>
      refusals-- > 0
        ? Promise.reject(new CaptureError('rate_limited', 'This request exceeds the quota.'))
        : Promise.resolve(new Blob()),
    );
    expect((await capturer.pass(subjects({ card: [1] }))).captured).toHaveLength(1);
    expect(page.log.filter((entry) => entry === 'capture')).toHaveLength(3);
    expect(page.log.filter((entry) => entry.startsWith('release'))).toHaveLength(3);
  });

  it('passes on a refusal for access, overlay restored', async () => {
    const page = new FakePage(new Map([[1, [10, 100, 200, 100]]]));
    const { capturer } = setup(page, () =>
      Promise.reject(
        new CaptureError('no_access', "Either the '<all_urls>' or 'activeTab' permission is required."),
      ),
    );
    await expect(capturer.pass(subjects({ card: [1] }))).rejects.toMatchObject({ code: 'no_access' });
    expect(page.log.at(-1)).toBe('release lease-1');
  });
});

describe('ThumbnailCapturer.captureAll', () => {
  const page = () =>
    new FakePage(
      new Map([
        [1, [0, 100, 200, 100]], // in view at the start
        [2, [0, 2000, 200, 100]],
        [3, [0, 2300, 200, 100]], // in view with 2
        [4, [0, 4500, 200, 100]],
        [5, [0, 5500, 200, 100]], // always covered
        [6, [0, 700, 100, 50]], // fixed toolbar, in view but covered: scrolling cannot help it
      ]),
    );

  it('scrolls top to bottom, capturing at each stop, then scrolls back to where the user was', async () => {
    const fake = page();
    fake.scroll = { x: 0, y: 50 };
    fake.obstructed.set(5, 'covered');
    fake.obstructed.set(6, 'covered');
    fake.fixed.add(6);
    const { capturer, captures } = setup(fake);
    const progress: string[] = [];
    const { unreachable, obstructions } = await capturer.captureAll(
      subjects({ a: [1], b: [2], c: [3], d: [4], e: [5], toolbar: [6] }),
      ({ done, total, captured }) =>
        progress.push(`${done}/${total} +${captured.map(({ atomId }) => atomId).join(',')}`),
      new AbortController().signal,
    );

    expect(captures).toEqual([50, 1800, 4300]);
    expect(progress).toEqual(['1/6 +atom-a', '3/6 +atom-b,atom-c', '4/6 +atom-d', '4/6 +']);
    expect(unreachable).toEqual(['e', 'toolbar']);
    // Seen in view and covered, so the panel can say what was in the way.
    expect(obstructions).toEqual(
      new Map([
        ['e', 'covered'],
        ['toolbar', 'covered'],
      ]),
    );
    expect(fake.log.filter((entry) => entry.startsWith('scroll'))).toEqual([
      'scroll 1800',
      'scroll 4300',
      'scroll 5200', // tries the covered one once from its own stop
      'scroll 50', // back where the user was
    ]);
    expect(fake.scroll.y).toBe(50);
  });

  it('scrolls up to an instance cut by the top of the view', async () => {
    const fake = page();
    fake.scroll = { x: 0, y: 150 }; // the first card shows only its lower half
    const { capturer, captures } = setup(fake);
    await capturer.captureAll(subjects({ a: [1] }), () => undefined, new AbortController().signal);
    expect(captures).toEqual([0]);
    expect(fake.scroll.y).toBe(150);
  });

  it('scrolls back even when a capture fails part way', async () => {
    const fake = page();
    let calls = 0;
    const { capturer } = setup(fake, () =>
      ++calls === 2 ? Promise.reject(new CaptureError('no_access', 'refused')) : Promise.resolve(new Blob()),
    );
    await expect(
      capturer.captureAll(
        subjects({ a: [1], b: [2], d: [4] }),
        () => undefined,
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: 'no_access' });
    expect(fake.scroll.y).toBe(0);
    expect(fake.log.at(-1)).toBe('scroll 0');
  });

  it('stops when aborted, and scrolls back', async () => {
    const fake = page();
    const controller = new AbortController();
    const { capturer } = setup(fake);
    const run = capturer.captureAll(
      subjects({ a: [1], b: [2], d: [4] }),
      ({ done }) => {
        if (done === 1) controller.abort(new Error('stopped'));
      },
      controller.signal,
    );
    await expect(run).rejects.toThrow('stopped');
    expect(fake.scroll.y).toBe(0);
  });

  it('measures again where the page is when the user scrolled during a stop', async () => {
    const fake = page();
    fake.scrollDuringHide = { x: 0, y: 30 };
    const { capturer } = setup(fake);
    const { unreachable } = await capturer.captureAll(
      subjects({ a: [1] }),
      () => undefined,
      new AbortController().signal,
    );
    expect(unreachable).toEqual([]);
    expect(fake.log.filter((entry) => entry.startsWith('frame'))).toHaveLength(2);
  });
});
