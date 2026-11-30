import { inventoryExportSchema, type InventoryExport } from '@component-atlas/schema';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from './fixtures';
import {
  PUBLISHED_SCHEMA_FILE,
  checkPublishedSchema,
  serialiseExportJsonSchema,
  writePublishedSchema,
} from './json-schema';

const GOLDEN_DIR = path.join(REPO_ROOT, 'packages/inventory/src/export/__golden__');
const golden = (file: string): InventoryExport =>
  JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, file), 'utf8')) as InventoryExport;

/** A standard validator over the committed file, as a consumer outside this repository would use it. */
function publishedValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  return ajv.compile(JSON.parse(fs.readFileSync(PUBLISHED_SCHEMA_FILE, 'utf8')) as object);
}

describe('the published JSON Schema of the export', () => {
  it('is exactly what the Zod schema generates (run `pnpm atlas schema --write` after changing it)', async () => {
    expect(fs.readFileSync(PUBLISHED_SCHEMA_FILE, 'utf8')).toBe(serialiseExportJsonSchema());
    expect(await checkPublishedSchema()).toEqual({ status: 'up_to_date' });
  });

  it('reports a committed file that drifted or is missing', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-schema-'));
    const file = path.join(dir, 'schema.json');
    try {
      expect(await checkPublishedSchema(file)).toEqual({ status: 'missing' });
      await writePublishedSchema(file);
      expect(await checkPublishedSchema(file)).toEqual({ status: 'up_to_date' });
      fs.writeFileSync(file, serialiseExportJsonSchema().replace('"minLength": 1', '"minLength": 2'));
      expect(await checkPublishedSchema(file)).toEqual({ status: 'drifted' });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it.each(['inventory.json', 'inventory-thumbnails.json'])(
    'validates the golden export %s with Ajv',
    (file) => {
      const validate = publishedValidator();
      const document = golden(file);

      expect(validate(document), JSON.stringify(validate.errors)).toBe(true);
      expect(inventoryExportSchema.safeParse(document).success).toBe(true);
    },
  );

  it.each([
    ['an unknown field', (doc: InventoryExport) => ({ ...doc, extra: true })],
    ['another schema version', (doc: InventoryExport) => ({ ...doc, schemaVersion: 1 })],
    [
      'a scan time that is not ISO 8601 UTC',
      (doc: InventoryExport) => ({ ...doc, scan: { ...doc.scan, scannedAt: 'yesterday' } }),
    ],
    [
      'a thumbnail that is not a WebP data URI',
      (doc: InventoryExport) => ({
        ...doc,
        components: doc.components.map((component) =>
          component.thumbnail
            ? { ...component, thumbnail: { ...component.thumbnail, dataUri: 'https://x.test/a.webp' } }
            : component,
        ),
      }),
    ],
    [
      'a component without atoms',
      (doc: InventoryExport) => ({
        ...doc,
        components: doc.components.map((component) => ({ ...component, atoms: [] })),
      }),
    ],
  ])('rejects %s, as the Zod schema does', (_case, mutate) => {
    const validate = publishedValidator();
    const document = mutate(golden('inventory-thumbnails.json'));

    expect(validate(document)).toBe(false);
    expect(inventoryExportSchema.safeParse(document).success).toBe(false);
  });
});
