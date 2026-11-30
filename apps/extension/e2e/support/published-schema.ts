import { REPO_ROOT } from '@component-atlas/capture';
import {
  EXPORT_JSON_SCHEMA_PATH,
  inventoryExportSchema,
  type InventoryExport,
} from '@component-atlas/schema';
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import fs from 'node:fs';
import path from 'node:path';

let validator: ValidateFunction | undefined;

/** Ajv over the committed JSON Schema, as a consumer outside this repository validates an export. */
function publishedValidator(): ValidateFunction {
  if (validator) return validator;
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  const schema = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, EXPORT_JSON_SCHEMA_PATH), 'utf8')) as object;
  validator = ajv.compile(schema);
  return validator;
}

/**
 * Parses a downloaded JSON export, checking it against the published JSON
 * Schema (schemas/inventory-v2.schema.json) and the Zod schema it is
 * generated from: the file must pass both.
 * @throws Error listing Ajv's errors when it does not fit the published schema
 */
export function parsePublishedExport(text: string): InventoryExport {
  const document: unknown = JSON.parse(text);
  const validate = publishedValidator();
  if (!validate(document)) {
    throw new Error(
      `The export does not validate against ${EXPORT_JSON_SCHEMA_PATH}: ${JSON.stringify(validate.errors)}`,
    );
  }
  return inventoryExportSchema.parse(document);
}
