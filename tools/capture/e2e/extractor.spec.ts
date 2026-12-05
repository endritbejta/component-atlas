import { SNAPSHOT_VERSION, type NodeRecord, type Snapshot } from '@component-atlas/schema';
import { test as base, chromium, expect, type Browser, type Page } from '@playwright/test';
import { extractInPage, injectExtractor, newCaptureContext } from '../src';
import { serveSynthetic } from './support/static-server';

const VIEWPORT = { width: 1280, height: 800 };

const test = base.extend<
  { open: (file: string) => Promise<Page> },
  { server: Awaited<ReturnType<typeof serveSynthetic>>; browser: Browser }
>({
  server: [
    // Playwright requires the destructuring pattern even when no fixtures are used.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const server = await serveSynthetic();
      await use(server);
      await server.close();
    },
    { scope: 'worker' },
  ],
  browser: [
    // eslint-disable-next-line no-empty-pattern -- same as above
    async ({}, use) => {
      const browser = await chromium.launch({ channel: 'chromium' });
      await use(browser);
      await browser.close();
    },
    { scope: 'worker' },
  ],
  /** Opens a synthetic fixture in a fresh capture context, extractor injected. */
  open: async ({ browser, server }, use) => {
    const contexts: Awaited<ReturnType<typeof newCaptureContext>>[] = [];
    await use(async (file) => {
      const context = await newCaptureContext(browser, VIEWPORT);
      contexts.push(context);
      const page = await context.newPage();
      await page.goto(server.url(file));
      await injectExtractor(page);
      return page;
    });
    await Promise.all(contexts.map((context) => context.close()));
  },
});

/** One line per node, indented by depth: `tag.leaf [flags]`. Reads like the DOM it came from. */
const outline = (nodes: NodeRecord[]) =>
  nodes.map((node) => {
    const flags = [
      node.hidden && `hidden=${node.hidden}`,
      node.shadowHost !== undefined && `host=${node.shadowHost}`,
      node.repeatsOmitted && `+${node.repeatsOmitted}`,
      node.style && 'styled',
    ].filter(Boolean);
    const leaf = node.leaf ? `.${node.leaf}` : '';
    return `${'  '.repeat(node.depth)}${node.tag}${leaf}${flags.length ? ` [${flags.join(' ')}]` : ''}`;
  });

const byTestId = (snapshot: Snapshot, testId: string) => {
  const node = snapshot.nodes.find((candidate) => candidate.attrs['data-testid'] === testId);
  if (!node) throw new Error(`no node with data-testid=${testId}`);
  return node;
};

test.describe('extractor on fixtures/synthetic/extractor-basics.html', () => {
  let snapshot: Snapshot;

  test.beforeEach(async ({ open }) => {
    snapshot = await extractInPage(await open('extractor-basics.html'), { deep: false });
  });

  test('records the page in pre-order with the expected shape', () => {
    const items = Array.from(
      { length: 200 },
      (_, index) => `        li [${index === 199 ? '+50 ' : ''}styled]`,
    );
    expect(outline(snapshot.nodes)).toEqual([
      'html',
      '  body',
      '    header [styled]', // banner landmark
      '      nav [styled]',
      '        a.text [styled]',
      '        a.text [styled]',
      '    main [styled]',
      '      div',
      // Each open shadow tree follows its host, then the host's light-DOM (slotted) children.
      '        x-card [styled]',
      '          article [host=8 styled]',
      '            h3.text [host=8 styled]',
      '            slot [host=8 styled]',
      '          span.text [styled]',
      '        x-card [styled]',
      '          article [host=13 styled]',
      '            h3.text [host=13 styled]',
      '            slot [host=13 styled]',
      '          span.text [styled]',
      // display: contents fails checkVisibility() but its children render, so it is kept.
      '      div',
      '        span.text [styled]',
      '        span.text [styled]',
      '      button [styled]',
      '        svg.svg', // one leaf: no <circle>, no <path>
      '      ul',
      ...items, // 250 identical <li>: 200 extracted, 50 counted on the last one kept
      // .ghost (opacity: 0) and <p hidden> are gone; the password field keeps only its type.
      '      input.input',
      // Closed overlays are kept with their content, flagged.
      '    dialog [hidden=dialog styled]',
      '      h2.text [hidden=dialog]',
      '      button.text [hidden=dialog styled]',
      '    div.text [hidden=popover]',
    ]);
  });

  test('keeps parents before children and ids equal to positions', () => {
    snapshot.nodes.forEach((node, index) => {
      expect(node.id).toBe(index);
      expect(node.parent).toBeLessThan(node.id);
      if (node.parent >= 0) expect(node.depth).toBe((snapshot.nodes[node.parent]?.depth ?? -2) + 1);
    });
  });

  test('summarises text by kind and keeps only short samples', () => {
    const prices = snapshot.nodes.filter((node) => node.text.kind === 'price').map((node) => node.text);
    expect(prices).toEqual([
      { kind: 'price', len: 6, sample: '$12.99' },
      { kind: 'price', len: 5, sample: '€8,50' },
    ]);
  });

  test('gives a display: contents element the union of its children’s boxes', () => {
    const contents = snapshot.nodes.find((node) => node.classes.includes('contents'));
    const children = snapshot.nodes.filter((node) => node.parent === contents?.id);
    expect(children.map((child) => child.rect)).toEqual([
      [0, 164, 100, 20],
      [0, 184, 100, 20],
    ]);
    expect(contents?.rect).toEqual([0, 164, 100, 40]);
  });

  test('never records what is in a password field', () => {
    const password = snapshot.nodes.find((node) => node.attrs.type === 'password');
    expect(password).toMatchObject({
      tag: 'input',
      leaf: 'input',
      attrs: { type: 'password' },
      text: { kind: 'none', len: 0 },
    });
    expect(JSON.stringify(snapshot)).not.toMatch(/hunter2|"pw"/);
  });

  test('quantises the style of an icon button', () => {
    const button = snapshot.nodes.find((node) => node.classes.includes('icon-button'));
    expect(button).toMatchObject({ role: 'button', attrs: { type: 'button', 'aria-label': 'Search' } });
    expect(button?.style).toMatchObject({
      display: 'inline-block',
      borderRadius: 'pill', // 999px on a 40×40 box
      cursor: 'pointer',
      width: 'intrinsic',
      aspect: 0,
      fontWeight: 400,
    });
  });

  test('reports what it did in the metadata', () => {
    expect(snapshot.meta).toMatchObject({
      snapshotVersion: SNAPSHOT_VERSION,
      viewport: VIEWPORT,
      devicePixelRatio: 1,
      // 229 records; visited adds the 50 run tails and the 2 invisible paragraphs.
      counts: { nodes: 229, visited: 281, omitted: 50, shadowRoots: 2 },
      truncated: false,
      settled: true,
    });
    expect(snapshot.meta.counts.styled).toBe(snapshot.nodes.filter((node) => node.style).length);
    expect(byTestId(snapshot, 'card-a').style?.display).toBe('block');
  });
});

test('two captures of the same page produce byte-identical node arrays', async ({ open }) => {
  for (const file of ['extractor-basics.html', 'product-grid.html']) {
    const first = await extractInPage(await open(file), { deep: false });
    const second = await extractInPage(await open(file), { deep: false });
    expect(JSON.stringify(second.nodes), file).toBe(JSON.stringify(first.nodes));
  }
});

test('a ~5,000-element page extracts in under a second without a long task', async ({ open }) => {
  const page = await open('product-grid.html');
  // Extract and observe in one evaluate, returning only the metadata: handing all nodes back to
  // Node is itself a long task (Playwright serialises them on the page's main thread), and it is
  // not one the extension ever pays.
  const { meta, longTasks } = await page.evaluate(async () => {
    const extractor = globalThis.__componentAtlas;
    if (!extractor) throw new Error('The extractor bundle is not injected.');
    const tasks: { start: number; duration: number }[] = [];
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) tasks.push({ start: entry.startTime, duration: entry.duration });
    });
    observer.observe({ type: 'longtask' });
    const started = performance.now();
    const { meta } = await extractor.extract({ deep: false });
    const finished = performance.now();
    // Long-task entries are delivered after the task ends; give the last slice time to report.
    await new Promise((resolve) => setTimeout(resolve, 100));
    observer.disconnect();
    return { meta, longTasks: tasks.filter((task) => task.start >= started && task.start <= finished) };
  });

  const { structure, styles, stabilise, total } = meta.durations;
  test.info().annotations.push({
    type: 'performance',
    description:
      `${meta.counts.nodes} nodes: structure ${structure} ms + styles ${styles} ms ` +
      `(stabilise ${stabilise} ms, total ${total} ms); long tasks: ${JSON.stringify(longTasks)}`,
  });
  console.log(test.info().annotations.at(-1)?.description);
  expect(meta.counts.nodes).toBeGreaterThan(4500);
  expect(structure + styles).toBeLessThan(1000);
  expect(longTasks).toEqual([]);
});
