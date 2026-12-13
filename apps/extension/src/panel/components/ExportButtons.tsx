import type { ExportScan, ExportThumbnail, Inventory, ThumbnailLookup } from '@component-atlas/inventory';
import { useState } from 'react';
import { exportInventory, type ExportFormat } from '../export/export-inventory';
import { Button, Checkbox, Notice } from '../ui';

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
      <Checkbox
        checked={withThumbnails}
        onChange={setWithThumbnails}
        testId="export-thumbnails"
        title="Embed each component's thumbnail in the file. They show page content and make it much larger."
      >
        Thumbnails
      </Checkbox>
      <Button
        icon="braces"
        aria-label="Export as JSON"
        data-testid="export-json"
        title="Versioned JSON"
        onClick={() => {
          run('json');
        }}
      >
        JSON
      </Button>
      <Button
        icon="markdown"
        aria-label="Export as Markdown"
        data-testid="export-markdown"
        title="Readable report"
        onClick={() => {
          run('markdown');
        }}
      >
        Markdown
      </Button>
      {error && (
        <Notice tone="error" role="alert" inline>
          Export failed: {error}
        </Notice>
      )}
    </span>
  );
}
