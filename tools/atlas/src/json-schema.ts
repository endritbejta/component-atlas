import { EXPORT_JSON_SCHEMA_PATH, inventoryExportJsonSchema } from '@component-atlas/schema';
import fs from 'node:fs/promises';
import path from 'node:path';
import { REPO_ROOT } from './fixtures';

/** The committed JSON Schema of the export: schemas/inventory-v<version>.schema.json. */
export const PUBLISHED_SCHEMA_FILE = path.join(REPO_ROOT, EXPORT_JSON_SCHEMA_PATH);

/** The schema as it is committed: generated from the Zod schema, two-space JSON, a final newline. */
export function serialiseExportJsonSchema(): string {
  return `${JSON.stringify(inventoryExportJsonSchema(), null, 2)}\n`;
}

export type SchemaDrift = { status: 'up_to_date' } | { status: 'missing' } | { status: 'drifted' };

/** Whether the committed file still says exactly what the Zod schema generates. */
export async function checkPublishedSchema(file = PUBLISHED_SCHEMA_FILE): Promise<SchemaDrift> {
  let committed: string;
  try {
    committed = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return { status: 'missing' };
    throw error;
  }
  return committed === serialiseExportJsonSchema() ? { status: 'up_to_date' } : { status: 'drifted' };
}

export async function writePublishedSchema(file = PUBLISHED_SCHEMA_FILE): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, serialiseExportJsonSchema());
}
