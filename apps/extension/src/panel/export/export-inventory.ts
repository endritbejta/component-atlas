import {
  buildInventoryExport,
  renderInventoryMarkdown,
  serializeInventoryJson,
  type ExportOptions,
  type ExportScan,
  type Inventory,
} from '@component-atlas/inventory';
import { EXPORT_FILE_PREFIX } from '../../config';
import { downloadText } from './download';

export const EXPORT_FORMATS = ['json', 'markdown'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

const FORMATS: Readonly<Record<ExportFormat, { extension: string; type: string }>> = {
  json: { extension: 'json', type: 'application/json' },
  markdown: { extension: 'md', type: 'text/markdown' },
};

/** `component-atlas-shop.example.com-category-shoes-20261129T101500Z.json`: the page and the scan's time. */
export function exportFilename(scan: ExportScan, format: ExportFormat): string {
  const { host, pathname } = new URL(scan.pageKey);
  const page = `${host}${pathname}`.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  const time = new Date(scan.scannedAt).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  return `${EXPORT_FILE_PREFIX}-${page || 'page'}-${time}.${FORMATS[format].extension}`;
}

/** Builds the export of what the panel shows and downloads it. */
export function exportInventory(
  inventory: Inventory,
  scan: ExportScan,
  format: ExportFormat,
  options: ExportOptions = {},
): void {
  const document = buildInventoryExport(inventory, scan, options);
  const text = format === 'json' ? serializeInventoryJson(document) : renderInventoryMarkdown(document);
  downloadText(exportFilename(scan, format), text, FORMATS[format].type);
}
