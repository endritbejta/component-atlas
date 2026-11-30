import {
  EXPORT_SCHEMA,
  EXPORT_SCHEMA_VERSION,
  type ComponentEdit,
  type ExportedComponent,
  type ExportedThumbnail,
  type InventoryExport,
  type NameSource,
  type ScanRecord,
  type ThumbnailRecord,
} from '@component-atlas/schema';
import type { Inventory, InventoryEntry } from '../inventory';
import { componentThumbnail, thumbnailDataUri, type ThumbnailLookup } from '../thumbnails/thumbnails';

/** What an export says about the scan it was made from. */
export type ExportScan = Pick<
  ScanRecord,
  'id' | 'pageKey' | 'origin' | 'scannedAt' | 'engineVersion' | 'extractorVersion' | 'settingsHash'
> & { stats: Pick<ScanRecord['stats'], 'elements' | 'truncated' | 'viewport'> };

/** What an export needs of a thumbnail: the stored image and its size. */
export type ExportThumbnail = Pick<ThumbnailRecord, 'width' | 'height' | 'partial' | 'data'>;

export interface ExportOptions {
  /**
   * Include each component's thumbnail as a data URI. Off unless given: the
   * images make the file many times larger, and they show page content.
   */
  readonly thumbnails?: ThumbnailLookup<ExportThumbnail>;
}

/**
 * The inventory as the versioned export (`component-atlas/inventory` v2).
 * Deterministic: built from the scan, the inventory and the thumbnails alone
 * (the timestamp is the scan's), with every object's keys in a fixed order,
 * so the same inputs serialise to the same bytes.
 */
export function buildInventoryExport(
  inventory: Inventory,
  scan: ExportScan,
  options: ExportOptions = {},
): InventoryExport {
  const { thumbnails } = options;
  const visible = inventory.entries.filter(({ marks }) => !marks.hidden);
  const hidden = inventory.entries.filter(({ marks }) => marks.hidden);
  const attached = inventory.outcomes.filter(({ status }) => status === 'attached').length;
  return {
    schema: EXPORT_SCHEMA,
    schemaVersion: EXPORT_SCHEMA_VERSION,
    page: { url: scan.pageKey, origin: scan.origin, viewport: { ...scan.stats.viewport } },
    scan: {
      id: scan.id,
      scannedAt: new Date(scan.scannedAt).toISOString(),
      engineVersion: scan.engineVersion,
      extractorVersion: scan.extractorVersion,
      settingsHash: scan.settingsHash,
      elements: scan.stats.elements,
      truncated: scan.stats.truncated,
    },
    overrides: { attached, unmatched: inventory.outcomes.length - attached },
    thumbnails: thumbnails !== undefined,
    components: visible.map((entry) => {
      const exported = exportComponent(entry);
      return thumbnails ? { ...exported, thumbnail: exportThumbnail(entry, thumbnails) } : exported;
    }),
    hidden: hidden.map(({ component }) => ({ id: component.id, name: component.name })),
  };
}

function nameSource({ marks }: InventoryEntry): NameSource {
  if (marks.renamedFrom !== null) return 'user';
  return marks.splitFrom === null ? 'engine' : 'split';
}

function edits({ marks }: InventoryEntry): ComponentEdit[] {
  const done: ComponentEdit[] = [];
  if (marks.renamedFrom !== null) done.push('renamed');
  if (marks.mergedFrom.length > 0) done.push('merged');
  if (marks.splitFrom !== null || marks.splitInto.length > 0) done.push('split');
  return done;
}

function exportComponent(entry: InventoryEntry): ExportedComponent {
  const { component } = entry;
  const source = nameSource(entry);
  const { rule, strength, signal } = component.nameEvidence;
  return {
    id: component.id,
    name: component.name,
    nameSource: source,
    nameEvidence: source === 'engine' ? { rule, strength, signal } : null,
    category: component.category,
    confidence: { band: component.confidence.band, score: component.confidence.score },
    instanceCount: component.instanceCount,
    structure: component.descriptor,
    tag: component.tag,
    role: component.role,
    landmark: component.landmark,
    style: component.styleSignature,
    classTokens: [...component.classTokens],
    scopeIds: [...component.scopeIds],
    atoms: [...component.atoms],
    variants: component.variants.map(({ id, label, differences, instanceCount }) => ({
      id,
      label,
      differences: [...differences],
      instanceCount,
    })),
    parts: component.parts.map((part) => ({
      id: part.id,
      name: part.name,
      category: part.category,
      structure: part.descriptor,
      instanceCount: part.instanceCount,
      coverage: part.coverage,
    })),
    edits: edits(entry),
  };
}

function exportThumbnail(
  { component }: InventoryEntry,
  lookup: ThumbnailLookup<ExportThumbnail>,
): ExportedThumbnail | null {
  const image = componentThumbnail(component, lookup);
  if (!image) return null;
  return {
    dataUri: thumbnailDataUri(image.data),
    width: image.width,
    height: image.height,
    partial: image.partial,
  };
}

/** Two-space indented JSON with a final newline. */
export const serializeInventoryJson = (inventoryExport: InventoryExport): string =>
  `${JSON.stringify(inventoryExport, null, 2)}\n`;
