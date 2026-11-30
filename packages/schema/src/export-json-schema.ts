import { z } from 'zod';
import { EXPORT_SCHEMA, EXPORT_SCHEMA_VERSION, inventoryExportSchema } from './export';

/**
 * Where the published JSON Schema of the export lives in the repository. Its
 * name carries the version, so a breaking change publishes a new file beside
 * the old one rather than changing what an old export validates against.
 */
export const EXPORT_JSON_SCHEMA_PATH = `schemas/inventory-v${EXPORT_SCHEMA_VERSION}.schema.json`;

/** A URN, not a URL: nothing is hosted yet, and a URL would promise that something is. */
export const EXPORT_JSON_SCHEMA_ID = `urn:${EXPORT_SCHEMA.replace('/', ':')}:v${EXPORT_SCHEMA_VERSION}`;

/**
 * The export's JSON Schema (draft 2020-12), generated from
 * `inventoryExportSchema` with Zod's own converter, so the published schema
 * and the one the extension validates with can never disagree. Consumers in
 * any language validate exports against the committed file; a test fails
 * when it no longer matches what this returns.
 */
export function inventoryExportJsonSchema(): Record<string, unknown> {
  const generated = z.toJSONSchema(inventoryExportSchema, {
    target: 'draft-2020-12',
    unrepresentable: 'throw',
  });
  return {
    $schema: generated.$schema,
    $id: EXPORT_JSON_SCHEMA_ID,
    title: `Component Atlas inventory export, version ${EXPORT_SCHEMA_VERSION}`,
    description:
      "One page's UI components, with the user's overrides applied, as the Component Atlas extension " +
      `exports them ("schema": "${EXPORT_SCHEMA}", "schemaVersion": ${EXPORT_SCHEMA_VERSION}). Generated from ` +
      'packages/schema/src/export.ts; do not edit by hand.',
    ...Object.fromEntries(Object.entries(generated).filter(([key]) => key !== '$schema')),
  };
}
