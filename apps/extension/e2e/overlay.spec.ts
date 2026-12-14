import type { Page } from '@playwright/test';
import type { ExtensionBrowser } from './support/extension-browser';
import { serveFixture } from './support/fixture-server';
import { OverlayProbe, elementRects } from './support/overlay-probe';
import { collectErrors, expect, test } from './support/test';

/** Highlighting this many instances must re-measure within one 60 Hz frame. */
const FRAME_BUDGET_MS = 16;

let server: Awaited<ReturnType<typeof serveFixture>>;
test.beforeAll(async () => {
  server = await serveFixture('overlay.html');
});
test.afterAll(async () => {
  await server.close();
});

/** Opens the fixture, grants access with a toolbar click, opens the panel and scans. */
async function scanFixture(extension: ExtensionBrowser, query = '') {
  const { page, tabId } = await extension.openTab(`${server.url}${query}`);
  const pageErrors = collectErrors(page);
  await extension.clickToolbarIcon(page);
  const panel = await extension.openPanel(tabId);
  const panelErrors = collectErrors(panel);
  await panel.getByRole('button', { name: 'Scan page' }).click();
  await expect(panel.getByTestId('component-list')).toBeVisible();
  return { page, panel, pageErrors, panelErrors, probe: await OverlayProbe.attach(page) };
}

/** Narrows the list to the one component whose root carries `classToken`. */
async function findComponent(panel: Page, classToken: string) {
  await panel.getByRole('searchbox', { name: 'Search components' }).fill(classToken);
  const row = panel.getByTestId('component-row');
  await expect(row).toHaveCount(1);
  return row;
}

async function pin(panel: Page, classToken: string) {
  const row = await findComponent(panel, classToken);
  await row.click();
  await expect(row).toHaveClass(/pinned/);
  return row;
}

test('lists named components with their category, variants and counts, and shows parts in the detail view', async ({
  extension,
}) => {
  const { panel, probe } = await scanFixture(extension);

  const row = await findComponent(panel, 'product-card');
  await expect(row.getByTestId('component-name')).toHaveText('ProductCard');
  await expect(row.getByTestId('component-category')).toHaveText('card');
  await expect(row.getByTestId('instance-count')).toHaveText('24');
  // The sale cards are another colour of the same card: one more atom, one more variant.
  await expect(row.getByTestId('atom-count')).toHaveText('2');
  await expect(row.getByTestId('variant-count')).toHaveText('2');
  // The card's image box (a placeholder showing its alt text) sits once in every card: a part of the
  // card, not a component of its own. An empty painted box would be decoration, not a part.
  await panel.getByRole('searchbox', { name: 'Search components' }).fill('');
  const names = await panel.getByTestId('component-name').allTextContents();
  expect(names).toContain('Button'); // the toolbar's buttons: a control reused on its own
  expect(names).not.toContain('Block');
  expect(new Set(names).size).toBe(names.length);

  await findComponent(panel, 'product-card');
  await row.getByRole('button', { name: /^Open/ }).click();
  const detail = panel.getByTestId('component-detail');
  await expect(detail.getByTestId('detail-name')).toHaveText('ProductCard');
  await expect(detail.getByTestId('name-evidence')).toContainText('price + heading');
  await expect(detail.getByTestId('part')).toHaveCount(1);
  await expect(detail.getByTestId('part')).toContainText('24 · in 100%');
  await expect(detail.getByTestId('atom')).toHaveCount(2);
  await expect(detail.getByTestId('confidence')).toHaveAttribute('data-band', 'high');
  await expect(detail.getByTestId('instance')).toHaveCount(24);
  await probe.expectAligned('focus', '.product-card'); // opening pins every instance
});

test('selecting a variant outlines only its instances, and selecting it again outlines them all', async ({
  extension,
}) => {
  const { panel, probe } = await scanFixture(extension);
  const row = await findComponent(panel, 'product-card');
  await row.getByRole('button', { name: /^Open/ }).click();

  const variants = panel.getByTestId('variant');
  await expect(variants).toHaveCount(2);
  await expect(variants.nth(0)).toContainText('default');
  await expect(variants.nth(1)).toContainText('sale');
  await expect(variants.nth(1)).toContainText('4');

  await variants.nth(1).click();
  await expect(variants.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await probe.expectAligned('focus', '.product-card--sale');

  await variants.nth(1).click();
  await expect(variants.nth(1)).toHaveAttribute('aria-pressed', 'false');
  await probe.expectAligned('focus', '.product-card');
});

test('outlines every instance within 1 px, before and after scroll, resize and inner-container scroll', async ({
  extension,
}) => {
  const { page, panel, probe } = await scanFixture(extension);

  await pin(panel, 'product-card');
  await probe.expectAligned('focus', '.product-card');
  await page.evaluate(() => {
    scrollTo(0, 700);
  });
  await probe.expectAligned('focus', '.product-card');
  await page.setViewportSize({ width: 820, height: 640 }); // the grid reflows to fewer columns
  await probe.expectAligned('focus', '.product-card');

  await pin(panel, 'feed-row');
  await probe.expectAligned('focus', '.feed-row');
  await page.evaluate(() => {
    document.querySelector('.inner')?.scrollBy(0, 150);
  });
  await probe.expectAligned('focus', '.feed-row');
  await page.evaluate(() => {
    document.querySelector('.outer')?.scrollBy(0, 90); // the container around it
  });
  await probe.expectAligned('focus', '.feed-row');
  await page.evaluate(() => {
    scrollBy(0, 300);
  });
  await probe.expectAligned('focus', '.feed-row');
});

test('keeps sticky and fixed elements outlined while the window scrolls', async ({ extension }) => {
  const { page, panel, probe } = await scanFixture(extension);

  await pin(panel, 'nav-link');
  await probe.expectAligned('focus', '.nav-link');
  await page.evaluate(() => {
    scrollTo(0, 900); // the header is stuck to the top now
  });
  await probe.expectAligned('focus', '.nav-link');

  await pin(panel, 'toolbar-btn');
  await probe.expectAligned('focus', '.toolbar-btn');
  await page.evaluate(() => {
    scrollTo(0, 100);
  });
  await probe.expectAligned('focus', '.toolbar-btn');
  const boxes = await probe.boxes('focus');
  expect(boxes.map(({ index }) => index)).toEqual([0, 1, 2]);
});

test('follows re-rendered elements, and lists removed ones as no longer on page', async ({ extension }) => {
  const { page, panel, probe } = await scanFixture(extension);

  const row = await pin(panel, 'live-item');
  await probe.expectAligned('focus', '.live-item');

  await page.evaluate(() => {
    (window as unknown as { rerenderLive: () => void }).rerenderLive();
  });
  await probe.expectAligned('focus', '.live-item');

  await page.evaluate(() => {
    (window as unknown as { removeLastLive: () => void }).removeLastLive();
  });
  await probe.expectAligned('focus', '.live-item'); // 5 boxes now; the sixth is hidden

  await row.getByRole('button', { name: /^Open/ }).click();
  const instances = panel.getByTestId('instance');
  await expect(instances).toHaveCount(6);
  await expect(instances.nth(5)).toHaveAttribute('data-state', 'gone');
  await expect(instances.nth(5)).toContainText('instance no longer on page');
  await expect(instances.nth(0)).toHaveAttribute('data-state', 'present');
});

test('adds one overlay host and nothing else to the page, and logs no errors', async ({ extension }) => {
  const { page, tabId } = await extension.openTab(server.url);
  const pageErrors = collectErrors(page);
  const before = await page.evaluate(() => document.documentElement.outerHTML);
  await extension.clickToolbarIcon(page);
  const panel = await extension.openPanel(tabId);
  const panelErrors = collectErrors(panel);
  await panel.getByRole('button', { name: 'Scan page' }).click();
  const probe = await OverlayProbe.attach(page);

  await (await findComponent(panel, 'product-card')).hover();
  await expect.poll(async () => (await probe.boxes('hover')).length).toBe(24);
  await pin(panel, 'product-card');
  await panel.getByRole('button', { name: 'X-ray' }).click();
  await expect.poll(async () => (await probe.boxes('xray')).length).toBeGreaterThan(0);

  const after = await page.evaluate(() => {
    const clone = document.documentElement.cloneNode(true) as Element;
    for (const host of clone.querySelectorAll('component-atlas-overlay')) host.remove();
    return clone.outerHTML;
  });
  expect(after).toBe(before);
  expect(await probe.hostCount()).toBe(1);

  await panel.close(); // the last panel leaving takes the overlay with it
  await expect.poll(() => probe.hostCount()).toBe(0);
  expect(pageErrors).toEqual([]);
  expect(panelErrors).toEqual([]);
});

test('hover outlines are transient, and X-ray outlines every component in its own colour', async ({
  extension,
}) => {
  const { panel, probe, pageErrors, panelErrors } = await scanFixture(extension);

  const row = await findComponent(panel, 'feed-row');
  await row.hover();
  await probe.expectAligned('hover', '.feed-row');
  await panel.getByTestId('component-list').hover({ position: { x: 5, y: 200 } }); // empty space below the row
  await panel.mouse.move(0, 0);
  await expect.poll(async () => (await probe.boxes('hover')).length).toBe(0);

  await panel.getByRole('searchbox', { name: 'Search components' }).fill('');
  const components = await panel.getByTestId('component-row').count();
  await panel.getByRole('button', { name: 'X-ray' }).click();
  await expect
    .poll(async () => new Set((await probe.boxes('xray')).map(({ group }) => group)).size)
    .toBe(components);
  const colours = new Set((await probe.boxes('xray')).map(({ colour }) => colour));
  expect(colours.size).toBe(components);
  expect(pageErrors).toEqual([]);
  expect(panelErrors).toEqual([]);
});

test('scrolls to an instance clicked in the detail view and pulses it', async ({ extension }) => {
  const { page, panel, probe } = await scanFixture(extension);

  const row = await findComponent(panel, 'product-card');
  await row.getByRole('button', { name: /^Open/ }).click();
  await panel.getByTestId('instance').nth(21).click();

  await expect
    .poll(() =>
      page.evaluate(() => {
        const rect = document.querySelectorAll('.product-card')[21]?.getBoundingClientRect();
        return rect ? rect.top >= 0 && rect.bottom <= innerHeight : false;
      }),
    )
    .toBe(true);
  await expect
    .poll(async () => {
      const [pulse] = await probe.boxes('pulse');
      const target = (await elementRects(page, '.product-card'))[21];
      return pulse?.rect && target
        ? Math.max(...pulse.rect.map((v, i) => Math.abs(v - (target[i] ?? 0))))
        : null;
    })
    .toBeLessThanOrEqual(1);
});

test('drives the inventory from the keyboard', async ({ extension }) => {
  const { panel, probe } = await scanFixture(extension);

  await panel.keyboard.press('/');
  await panel.keyboard.type('feed-row');
  await panel.keyboard.press('Escape'); // leaves the search field
  await panel.keyboard.press('h');
  await probe.expectAligned('focus', '.feed-row');
  await panel.keyboard.press('Escape');
  await expect.poll(async () => (await probe.boxes('focus')).length).toBe(0);

  await panel.keyboard.press('/'); // focuses the search field with its text selected
  await panel.keyboard.press('Backspace');
  await panel.keyboard.press('Enter'); // leaves the search field
  await panel.keyboard.press('j');
  await expect(panel.getByTestId('component-row').nth(1)).toHaveAttribute('aria-selected', 'true');
  await panel.keyboard.press('k');
  await panel.keyboard.press('Enter');
  await expect(panel.getByTestId('component-detail')).toBeVisible();
  await panel.keyboard.press('Escape');
  await expect(panel.getByTestId('component-list')).toBeVisible();
});

test(`re-measures about 500 outlines within ${FRAME_BUDGET_MS} ms on resize`, async ({ extension }) => {
  const { page, panel, probe } = await scanFixture(extension, '?cards=520');

  await pin(panel, 'product-card');
  await probe.expectAligned('focus', '.product-card');

  const durations: number[] = [];
  for (const width of [1100, 900, 1280, 760, 1024, 1180, 840, 1300]) {
    const since = await page.evaluate(() => performance.now());
    await page.setViewportSize({ width, height: 800 });
    const measured = await expect
      .poll(() =>
        page.evaluate(
          ({ name, since }) =>
            performance
              .getEntriesByName(name, 'measure')
              .filter((entry) => entry.startTime > since)
              .map((entry) => ({
                duration: entry.duration,
                detail: (entry as PerformanceMeasure).detail as unknown,
              })),
          { name: 'component-atlas:overlay-measure', since },
        ),
      )
      .toContainEqual(expect.objectContaining({ detail: { boxes: 520, reason: 'layout' } }))
      .then(() =>
        page.evaluate(
          (name) => performance.getEntriesByName(name, 'measure').at(-1)?.duration ?? Number.NaN,
          'component-atlas:overlay-measure',
        ),
      );
    durations.push(measured);
  }
  await probe.expectAligned('focus', '.product-card');

  durations.sort((a, b) => a - b);
  const median = durations[Math.floor(durations.length / 2)] ?? Number.NaN;
  const max = durations.at(-1) ?? Number.NaN;
  test.info().annotations.push({
    type: 'overlay re-measure, 520 boxes',
    description: `median ${median.toFixed(2)} ms, max ${max.toFixed(2)} ms over ${durations.length} resizes`,
  });
  console.log(
    `[perf] overlay re-measure of 520 boxes: median ${median.toFixed(2)} ms, max ${max.toFixed(2)} ms`,
  );
  expect(max).toBeLessThan(FRAME_BUDGET_MS);
});
