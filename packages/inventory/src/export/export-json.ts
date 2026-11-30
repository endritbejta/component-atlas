import {
  EXPORT_SCHEMA,
  EXPORT_SCHEMA_VERSION,
  type ComponentEdit,
  type ExportedComponent,
  type InventoryExport,
  type NameSource,
  type ScanRecord,
} from '@component-atlas/schema';
import type { Inventory, InventoryEntry } from '../inventory';

/** What an export says about the scan it was made from. */
export type ExportScan = Pick<
  ScanRecord,
  'id' | 'pageKey' | 'origin' | 'scannedAt' | 'engineVersion' | 'extractorVersion' | 'settingsHash'
> & { stats: Pick<ScanRecord['stats'], 'elements' | 'truncated' | 'viewport'> };

/**
 * The inventory as the versioned export (`component-atlas/inventory` v1).
 * Deterministic: built from the scan and the inventory alone (the timestamp
 * is the scan's), with every object's keys in a fixed order, so the same scan
 * and overrides serialise to the same bytes.
 */
export function buildInventoryExport(inventory: Inventory, scan: ExportScan): InventoryExport {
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
    components: visible.map(exportComponent),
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

/** Two-space indented JSON with a final newline. */
export const serializeInventoryJson = (inventoryExport: InventoryExport): string =>
  `${JSON.stringify(inventoryExport, null, 2)}\n`;
