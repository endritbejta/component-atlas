import type { CaptureViewport, FrameInstance } from '@component-atlas/schema';
import { toViewportBox, type Size, type ViewportBox } from './crop';
import type { Candidate, CaptureSubject } from './subjects';

/** Sub-pixel layout rounding: an instance this close to the captured area's edge still counts as inside. */
const EDGE_TOLERANCE_PX = 1;

/**
 * What to do about one subject in this frame:
 * - `capture`: crop `box` (viewport coordinates) out of the capture. `partial`
 *   when it is only the in-view part of an instance larger than the area.
 * - `wait`: no instance can be taken whole now; one may once it is scrolled to.
 * - `gone`: none of its instances is on the page any more.
 * - `unusable`: every instance on the page is too small to be worth a thumbnail.
 */
export type Choice =
  | {
      readonly kind: 'capture';
      readonly candidate: Candidate;
      readonly box: ViewportBox;
      readonly partial: boolean;
    }
  | { readonly kind: 'wait' }
  | { readonly kind: 'gone' }
  | { readonly kind: 'unusable' };

export interface SelectionRules {
  /** Smallest width and height worth a thumbnail, in CSS px. */
  readonly minSidePx: number;
}

/**
 * The representative instance of a subject in one frame. The rule, in order:
 *
 * 1. Candidates are the subject's first instances, in document order.
 * 2. Of those still on the page, the first that is at least `minSidePx` on
 *    each side, at least partly in view, not clipped by an overflow ancestor,
 *    not covered by another element, visible, and wholly inside the captured
 *    area is taken whole.
 * 3. Only when no candidate could ever fit the area (all are larger than the
 *    viewport in some direction), the first one that otherwise qualifies is
 *    taken as far as it is in view, marked partial.
 *
 * So the first instance on the page that can be captured as it looks wins:
 * the one in view now, without scrolling the page.
 */
export function chooseRepresentative(
  subject: CaptureSubject,
  instances: ReadonlyMap<number, FrameInstance | null>,
  viewport: Pick<CaptureViewport, 'scrollX' | 'scrollY'>,
  area: Size,
  { minSidePx }: SelectionRules,
): Choice {
  const onPage = subject.candidates.flatMap((candidate) => {
    const instance = instances.get(candidate.node);
    return instance ? [{ candidate, instance, box: toViewportBox(instance.rect, viewport) }] : [];
  });
  if (onPage.length === 0) return { kind: 'gone' };
  const usable = onPage.filter(({ box }) => box.width >= minSidePx && box.height >= minSidePx);
  if (usable.length === 0) return { kind: 'unusable' };

  const clear = usable.filter(({ instance }) => instance.view !== null && instance.view.obstruction === null);
  const whole = clear.find(({ box }) => isInside(box, area));
  if (whole) return { kind: 'capture', candidate: whole.candidate, box: whole.box, partial: false };

  if (usable.every(({ box }) => !fits(box, area))) {
    for (const { candidate, box } of clear) {
      const shown = intersect(box, area);
      if (shown && shown.width >= minSidePx && shown.height >= minSidePx)
        return { kind: 'capture', candidate, box: shown, partial: true };
    }
  }
  return { kind: 'wait' };
}

/** Whether the box could be shown whole somewhere in the area, wherever the page scrolled. */
const fits = (box: ViewportBox, area: Size) =>
  box.width <= area.width + EDGE_TOLERANCE_PX && box.height <= area.height + EDGE_TOLERANCE_PX;

const isInside = (box: ViewportBox, area: Size) =>
  box.left >= -EDGE_TOLERANCE_PX &&
  box.top >= -EDGE_TOLERANCE_PX &&
  box.left + box.width <= area.width + EDGE_TOLERANCE_PX &&
  box.top + box.height <= area.height + EDGE_TOLERANCE_PX;

function intersect(box: ViewportBox, area: Size): ViewportBox | null {
  const left = Math.max(0, box.left);
  const top = Math.max(0, box.top);
  const right = Math.min(area.width, box.left + box.width);
  const bottom = Math.min(area.height, box.top + box.height);
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}
