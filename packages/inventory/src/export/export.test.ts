import { inventoryExportSchema, type Override, type PageAnalysis } from '@component-atlas/schema';
import { describe, expect, it } from 'vitest';
import { applyOverrides } from '../apply-overrides';
import type { LoggedOverride } from '../inventory';
import { proposeHide, proposeMerge, proposeRename, proposeSplit, type Proposal } from '../propose';
import { buildAnalysis, hex } from '../testing/analysis-builder';
import { buildInventoryExport, serializeInventoryJson, type ExportScan } from './export-json';
import { renderInventoryMarkdown } from './export-markdown';

function analysis(): PageAnalysis {
  const built = buildAnalysis([
    {
      name: 'Button',
      tag: 'button',
      category: 'control',
      classTokens: ['btn'],
      atoms: [
        { name: 'btn', instances: [1, 2, 3, 4, 5, 6] },
        { name: 'btn-danger', style: 'bg:f00 fg:fff', instances: [7, 8] },
      ],
    },
    {
      name: 'ProductCard',
      tag: 'article',
      category: 'card',
      atoms: [
        { name: 'card', instances: [20, 21, 22] },
        { name: 'card-sale', instances: [23] },
      ],
    },
    { name: 'Chip', tag: 'span', category: 'control', atoms: [{ name: 'chip', instances: [30, 31] }] },
    { name: 'Footer', tag: 'footer', category: 'layout', atoms: [{ name: 'footer', instances: [90] }] },
    { name: 'Badge', tag: 'span', category: 'indicator', atoms: [{ name: 'badge', instances: [40, 41] }] },
  ]);
  // A part, and a descriptor with the characters Markdown has to escape.
  return {
    ...built,
    components: built.components.map((component) =>
      component.name === 'ProductCard'
        ? {
            ...component,
            descriptor: 'article(img, div(h3, span[price|sale]), `code`)',
            parts: [
              {
                id: hex('price'),
                atoms: [hex('price')],
                descriptor: 'span[price]',
                tag: 'span',
                role: null,
                instanceCount: 4,
                instances: [24, 25, 26, 27],
                name: 'Price',
                category: 'indicator',
                coverage: 1,
                outside: 0,
              },
            ],
          }
        : component,
    ),
  };
}

const SCAN: ExportScan = {
  id: 'scan-1',
  pageKey: 'https://shop.example.com/category/shoes',
  origin: 'https://shop.example.com',
  scannedAt: Date.UTC(2026, 10, 29, 10, 15, 0),
  engineVersion: '0.3.0',
  extractorVersion: '0.2.0',
  settingsHash: '0123456789abcdef',
  stats: { elements: 3412, truncated: false, viewport: { width: 1440, height: 900 } },
};

function accepted(proposal: Proposal): Override {
  if (!proposal.ok) throw new Error(proposal.message);
  return proposal.override;
}

function editedInventory() {
  const base = applyOverrides(analysis(), []);
  const log: LoggedOverride[] = [
    accepted(proposeRename(base, hex('card'), 'Product tile')),
    accepted(proposeMerge(base, hex('btn'), hex('chip'))),
    accepted(proposeSplit(base, hex('btn'), [hex('btn-danger')])),
    accepted(proposeHide(base, hex('badge'))),
    // Made on a component the page no longer has.
    {
      kind: 'hide',
      target: {
        ...accepted(proposeHide(base, hex('footer'))).target,
        id: hex('gone'),
        atoms: [hex('gone')],
        tag: 'aside',
      },
    },
  ].map((override, index) => ({ id: `o${index}`, override: override as Override }));
  return applyOverrides(analysis(), log);
}

describe('inventory export', () => {
  it('matches the golden JSON and Markdown', async () => {
    const exported = buildInventoryExport(editedInventory(), SCAN);
    await expect(serializeInventoryJson(exported)).toMatchFileSnapshot('./__golden__/inventory.json');
    await expect(renderInventoryMarkdown(exported)).toMatchFileSnapshot('./__golden__/inventory.md');
  });

  it('validates against its schema and round-trips through it byte for byte', () => {
    const json = serializeInventoryJson(buildInventoryExport(editedInventory(), SCAN));
    const parsed = inventoryExportSchema.parse(JSON.parse(json));
    expect(serializeInventoryJson(parsed)).toBe(json);
  });

  it('is byte-identical for the same scan and overrides', () => {
    const first = buildInventoryExport(editedInventory(), SCAN);
    const second = buildInventoryExport(editedInventory(), SCAN);
    expect(serializeInventoryJson(second)).toBe(serializeInventoryJson(first));
    expect(renderInventoryMarkdown(second)).toBe(renderInventoryMarkdown(first));
  });

  it('leaves hidden components out of the list, and node ids and page text out altogether', () => {
    const exported = buildInventoryExport(editedInventory(), SCAN);
    expect(exported.components.map(({ name }) => name)).not.toContain('Badge');
    expect(exported.hidden).toEqual([{ id: hex('badge'), name: 'Badge' }]);
    expect(exported.overrides).toEqual({ attached: 4, unmatched: 1 });
    const json = serializeInventoryJson(exported);
    expect(json).not.toMatch(/"instances"|"text"|"nodes"/);
  });

  it('says where each name came from', () => {
    const { components } = buildInventoryExport(editedInventory(), SCAN);
    const sources = Object.fromEntries(
      components.map(({ name, nameSource, edits }) => [name, { nameSource, edits }]),
    );
    expect(sources).toMatchObject({
      ProductTile: { nameSource: 'user', edits: ['renamed'] },
      Button: { nameSource: 'engine', edits: ['merged', 'split'] },
      ButtonLookBtnDanger: { nameSource: 'split', edits: ['split'] },
      Footer: { nameSource: 'engine', edits: [] },
    });
  });

  it('rejects a document with a field its version does not define', () => {
    const exported = buildInventoryExport(editedInventory(), SCAN);
    expect(inventoryExportSchema.safeParse({ ...exported, extra: 1 }).success).toBe(false);
    expect(inventoryExportSchema.safeParse({ ...exported, schemaVersion: 2 }).success).toBe(false);
  });
});
