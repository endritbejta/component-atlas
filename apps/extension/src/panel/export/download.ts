/**
 * Saves `text` as a file through a Blob URL and an anchor click, which needs
 * no `downloads` permission. The URL is released once the browser has had
 * time to start the download.
 */
export function downloadText(filename: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, REVOKE_AFTER_MS);
}

/** Long enough for Chrome to have read the Blob; it is in memory until then. */
const REVOKE_AFTER_MS = 10_000;
