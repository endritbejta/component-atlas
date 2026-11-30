import type { ViewportChange } from '@component-atlas/schema';

/**
 * Reports once scrolling or resizing has been quiet for `quietMs`, and when
 * the tab is shown again: the moments new instances may have come into view.
 * Scrolling inside a container counts too (a capture listener sees every
 * scroll event in the document, though they do not bubble).
 */
export function watchViewport(
  view: Window,
  onChange: (change: ViewportChange) => void,
  quietMs: number,
): () => void {
  const { document } = view;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const report = () => {
    timer = undefined;
    onChange({
      scrollX: view.scrollX,
      scrollY: view.scrollY,
      visible: document.visibilityState === 'visible',
    });
  };
  const settle = () => {
    clearTimeout(timer);
    timer = setTimeout(report, quietMs);
  };
  const listen = { capture: true, passive: true } as const;
  document.addEventListener('scroll', settle, listen);
  view.addEventListener('resize', settle);
  document.addEventListener('visibilitychange', settle);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('scroll', settle, listen);
    view.removeEventListener('resize', settle);
    document.removeEventListener('visibilitychange', settle);
  };
}
