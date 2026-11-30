import type { ExportScan, Inventory } from '@component-atlas/inventory';
import { useState } from 'react';
import { exportInventory, type ExportFormat } from '../export/export-inventory';

/** Downloads the inventory as shown, overrides applied, as JSON or Markdown. */
export function ExportButtons({ inventory, scan }: { inventory: Inventory; scan: ExportScan }) {
  const [error, setError] = useState<string | null>(null);
  const run = (format: ExportFormat) => {
    try {
      exportInventory(inventory, scan, format);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  };
  return (
    <span className="export">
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
