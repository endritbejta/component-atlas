import type { Obstruction } from '@component-atlas/schema';
import type { CaptureAllResult } from './capturer';

/**
 * How a finished "Capture all" went: what it set out to capture, how much no
 * stop could capture whole, and what was in the way of those, by kind.
 */
export interface CaptureAllReport {
  readonly total: number;
  readonly unreachable: number;
  readonly obstructions: Readonly<Record<Obstruction, number>>;
}

export function reportCaptureAll(
  total: number,
  { unreachable, obstructions }: CaptureAllResult,
): CaptureAllReport {
  const counts: Record<Obstruction, number> = { clipped: 0, covered: 0, invisible: 0 };
  for (const obstruction of obstructions.values()) counts[obstruction] += 1;
  return { total, unreachable: unreachable.length, obstructions: counts };
}

/**
 * The advice for what most of the left-out thumbnails had in the way. Only
 * these two have something the user can do; "Capture all" scrolls the window
 * alone, and a box scrolled by the user is captured as it settles.
 */
const ADVICE: Readonly<Partial<Record<Obstruction, string>>> = {
  covered:
    'Most were covered by another element: if a dialog or banner covers the page, close it, then Capture all again.',
  clipped:
    'Most are inside a box that scrolls on its own, which Capture all does not scroll: scroll that box to them to capture them.',
};

/**
 * What the panel says after a "Capture all" that captured none of the
 * thumbnails it set out to take; null otherwise. A few left out is ordinary
 * (tiny, clipped or fixed elements), and each placeholder says why on hover;
 * none at all looks like a broken button, so the panel says what happened and,
 * when most shared one obstruction the user can remove (a cookie or region
 * dialog over the page, content in its own scroll box), what to do.
 */
export function captureAllShortfall({ total, unreachable, obstructions }: CaptureAllReport): string | null {
  if (total === 0 || unreachable < total) return null;
  const summary = `Capture all could not capture any of the ${total} missing thumbnails: their instances were covered, clipped, too small or hidden.`;
  const main = (Object.keys(ADVICE) as Obstruction[]).find((kind) => obstructions[kind] * 2 > unreachable);
  return main ? `${summary} ${ADVICE[main] ?? ''}` : summary;
}
