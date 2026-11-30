/**
 * Why a capture attempt failed:
 * - `no_access`: Chrome refused it: a protected page, or the `activeTab`
 *   grant ended (the tab went to another origin).
 * - `tab_hidden`: the scanned tab is not the one showing in its window, so
 *   the visible tab would be someone else's page.
 * - `rate_limited`: Chrome still refused for its capture rate after the retries.
 * - `moved`: the page scrolled between measuring and capturing; the crops would miss.
 * - `page_gone`: the tab closed, or the page navigated or reloaded.
 * - `image_failed`: decoding the capture or encoding a thumbnail failed.
 */
export const CAPTURE_ERROR_CODES = [
  'no_access',
  'tab_hidden',
  'rate_limited',
  'moved',
  'page_gone',
  'image_failed',
] as const;
export type CaptureErrorCode = (typeof CAPTURE_ERROR_CODES)[number];

export class CaptureError extends Error {
  override readonly name = 'CaptureError';

  constructor(
    readonly code: CaptureErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

export const isCaptureError = (error: unknown): error is CaptureError => error instanceof CaptureError;

/**
 * Why a component or variant shows a placeholder instead of a thumbnail. The
 * panel never leaves an empty box: one of these always explains it.
 * - `pending`: not captured yet; it will be once an instance is in view.
 * - `not_on_page`: none of its instances is on the page any more.
 * - `not_visible`: no instance can be captured whole: too small, clipped,
 *   covered or invisible, even after "Capture all" scrolled to it.
 * - `not_captured`: a saved scan that has no thumbnail for it.
 * The rest repeat the capture errors that stop every capture on the page.
 */
export const THUMBNAIL_GAPS = [
  'pending',
  'not_on_page',
  'not_visible',
  'not_captured',
  'tab_hidden',
  'no_access',
  'page_gone',
  'failed',
] as const;
export type ThumbnailGap = (typeof THUMBNAIL_GAPS)[number];

/** The gap a failed capture leaves; `moved` leaves none worth showing, the next pass retries. */
export function gapOf(code: CaptureErrorCode): ThumbnailGap {
  switch (code) {
    case 'no_access':
    case 'tab_hidden':
    case 'page_gone':
      return code;
    case 'moved':
      return 'pending';
    case 'rate_limited':
    case 'image_failed':
      return 'failed';
  }
}

export const GAP_COPY: Readonly<Record<ThumbnailGap, string>> = {
  pending: 'Not captured yet: scroll to it on the page, or use Capture all.',
  not_on_page: 'None of its instances is on the page any more.',
  not_visible: 'No instance could be captured whole: too small, clipped, covered or invisible.',
  not_captured: 'No thumbnail was saved with this scan.',
  tab_hidden: 'The scanned tab is not showing: switch back to it to capture thumbnails.',
  no_access:
    'Chrome refused the capture: the page is protected, or access ended. Click the toolbar icon and scan again.',
  page_gone: 'The page navigated or reloaded: scan again to capture thumbnails.',
  failed: 'The capture failed.',
};
