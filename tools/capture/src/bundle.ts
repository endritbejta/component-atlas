import { build } from 'esbuild';
import path from 'node:path';

const ENTRY = path.join(import.meta.dirname, 'browser-entry.ts');

let cached: Promise<string> | undefined;

/**
 * Bundles the production extractor into one IIFE script, built from source on
 * first use so a capture can never run a stale bundle. Takes a few tens of ms.
 */
export function extractorBundle(): Promise<string> {
  cached ??= build({
    entryPoints: [ENTRY],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'chrome120',
    write: false,
    minify: false, // stack traces from a failed capture should be readable
    legalComments: 'none',
  }).then(({ outputFiles }) => {
    const [output] = outputFiles;
    if (!output) throw new Error('esbuild produced no output for the extractor bundle.');
    return output.text;
  });
  return cached;
}
