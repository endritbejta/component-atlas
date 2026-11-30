import type { ExportScan, ExportThumbnail, Inventory, ThumbnailLookup } from '@component-atlas/inventory';
import { useState } from 'react';
import { exportInventory, type ExportFormat } from '../export/export-inventory';

interface ExportButtonsProps {
  inventory: Inventory;
  scan: ExportScan;
  /** The thumbnails held, which the user may include. */
  thumbnails: ThumbnailLookup<ExportThumbnail>;
}

/**
 * Downloads the inventory as shown, overrides applied, as JSON or Markdown;
 * with thumbnails only when the user ticks the box, for each download.
 */
export function ExportButtons({ inventory, scan, thumbnails }: ExportButtonsProps) {
  const [error, setError] = useState<string | null>(null);
  const [withThumbnails, setWithThumbnails] = useState(false);
  const run = (format: ExportFormat) => {
    try {
      exportInventory(inventory, scan, format, withThumbnails ? { thumbnails } : {});
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  };
  return (
    <span className="export">
      <label title="Embed each component's thumbnail in the file. They show page content and make it much larger.">
        <input
          type="checkbox"
          data-testid="export-thumbnails"
          checked={withThumbnails}
          onChange={(event) => {
            setWithThumbnails(event.target.checked);
          }}
        />
        Thumbnails
      </label>
      <button
        type="button"
        className="secondary"
        aria-label="Export as JSON"
        data-testid="export-json"
        title="Versioned JSON"
        onClick={() => {
          run('json');
        }}
      >
        JSON
      </button>
      <button
        type="button"
        className="secondary"
        aria-label="Export as Markdown"
        data-testid="export-markdown"
        title="Readable report"
        onClick={() => {
          run('markdown');
        }}
      >
        Markdown
      </button>
      {error && (
        <span className="notice" role="alert">
          Export failed: {error}
        </span>
      )}
    </span>
  );
}
