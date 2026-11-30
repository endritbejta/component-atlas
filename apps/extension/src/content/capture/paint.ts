/**
 * Resolves once the page has painted a frame with its current styles: the
 * second animation frame from now runs after the first one was painted.
 * Background tabs run no animation frames, so it gives up after `timeoutMs`.
 */
export function afterNextPaint(view: Window, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = view.setTimeout(resolve, timeoutMs);
    view.requestAnimationFrame(() => {
      view.requestAnimationFrame(() => {
        view.clearTimeout(timer);
        resolve();
      });
    });
  });
}
