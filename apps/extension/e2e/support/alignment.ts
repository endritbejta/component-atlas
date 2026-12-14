import type { Page } from '@playwright/test';
import type { OverlayProbe, Rect } from './overlay-probe';
import { expect } from './test';

/** The plan's alignment tolerance: an outline within 1 px of its element on every side. */
export const ALIGNMENT_TOLERANCE_PX = 1;

/**
 * A focus outline is a border-box with a 2 px border (overlay-styles.ts), so
 * it is never drawn thinner than 4 px: a 1 px divider gets a 4 px outline at
 * its own position. Sizes are compared with that floor; positions never are.
 */
const MIN_OUTLINE_PX = 4;

/** How long the overlay gets to catch up with one measurement, and how many fresh measurements a check takes. */
const CATCH_UP_MS = 2_000;
const MEASUREMENTS = 4;

export interface AlignmentOutcome {
  /** Instances whose outline was compared (visible, with a box). */
  compared: number;
  /** Instances the detail view lists. */
  instances: number;
}

/**
 * Opens component `index`'s detail view, which pins its instances (focus
 * layer) and has the page script measure each one: the instance's
 * getBoundingClientRect() plus the scroll offsets, read by the only code that
 * knows which elements the scan found. Then checks that every focus outline,
 * read from outside the overlay's closed shadow root through CDP, is within
 * ALIGNMENT_TOLERANCE_PX of its instance's rect at the current scroll
 * position. Pages keep moving after they load (late images, ads, transitions),
 * so a measurement can go stale: when the outlines do not match one, the
 * detail view is reopened to measure again, up to MEASUREMENTS times, and the
 * last mismatch fails the check. Returns to the list afterwards.
 */
export async function expectComponentAligned(
  panel: Page,
  page: Page,
  probe: OverlayProbe,
  index: number,
): Promise<AlignmentOutcome> {
  let instances = 0;
  let mismatch = '';
  for (let attempt = 0; attempt < MEASUREMENTS; attempt++) {
    const measured = await openComponent(panel, index);
    instances = measured.length;
    const deadline = Date.now() + CATCH_UP_MS;
    for (;;) {
      const result = await compareOutlines(page, probe, measured);
      if (typeof result !== 'string') {
        await closeComponent(panel);
        return { ...result, instances };
      }
      mismatch = result;
      if (Date.now() > deadline) break;
      await page.waitForTimeout(100);
    }
    await closeComponent(panel);
  }
  expect(mismatch, `component #${index} after ${MEASUREMENTS} measurements (${instances} instances)`).toBe(
    'aligned',
  );
  return { compared: 0, instances };
}

/** Every visible focus outline against its measured instance: the count compared, or the first mismatch. */
async function compareOutlines(
  page: Page,
  probe: OverlayProbe,
  measured: readonly (Rect | null)[],
): Promise<{ compared: number } | string> {
  const [boxes, scroll] = await Promise.all([
    probe.boxes('focus'),
    page.evaluate(() => [scrollX, scrollY] as const),
  ]);
  let compared = 0;
  for (const box of boxes) {
    const rect = measured[box.index];
    if (!rect || (rect[2] === 0 && rect[3] === 0)) continue;
    if (!box.rect) return `instance ${box.index + 1} has no outline`;
    const expected: Rect = [
      rect[0] - scroll[0],
      rect[1] - scroll[1],
      Math.max(rect[2], MIN_OUTLINE_PX),
      Math.max(rect[3], MIN_OUTLINE_PX),
    ];
    const worst = Math.max(...box.rect.map((value, i) => Math.abs(value - (expected[i] ?? 0))));
    if (worst > ALIGNMENT_TOLERANCE_PX)
      return `instance ${box.index + 1} is ${worst.toFixed(1)} px off: outline ${JSON.stringify(box.rect)}, element ${JSON.stringify(expected)}`;
    compared++;
  }
  return { compared };
}

/**
 * Opens component `index`'s detail view and returns its instances' document
 * rects as measured by the page script (null for one no longer on the page).
 */
export async function openComponent(panel: Page, index: number): Promise<(Rect | null)[]> {
  // The list is virtualised: only rows near the viewport are in the DOM, so `nth` counts
  // rendered rows, not list positions, and scrolling a row into view changes which rows those
  // are. Callers count rows with the list at the top, so the row is picked there and then
  // followed by its component id.
  await panel.getByTestId('component-list').evaluate((list) => {
    list.scrollTop = 0;
  });
  const id = await panel.getByTestId('component-row').nth(index).getAttribute('data-component-id');
  if (id === null) throw new Error(`row ${index} has no component id`);
  const row = panel.locator(`[data-testid="component-row"][data-component-id="${id}"]`);
  // The open button only shows on the hovered row, and the list can move under the pointer
  // between the hover and the click: a page that keeps loading after a scroll brings up the
  // "page changed" notice above the list, and the pointer is then over the row before. So the
  // hover and the click are retried together.
  await expect(async () => {
    await row.scrollIntoViewIfNeeded();
    await row.hover();
    await row.getByRole('button', { name: /^Open/ }).click({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  const instances = panel.getByTestId('instance');
  await expect(instances.first()).not.toHaveAttribute('data-state', 'pending');
  return instances.evaluateAll((buttons) =>
    buttons.map((button) => {
      const values = button.getAttribute('data-rect')?.split(' ').map(Number);
      return values?.length === 4 ? (values as [number, number, number, number]) : null;
    }),
  );
}

/** Back to the list; clears the pinned highlight. */
export async function closeComponent(panel: Page): Promise<void> {
  await panel.keyboard.press('Escape');
  await expect(panel.getByTestId('component-list')).toBeVisible();
}
