// Checks the store package `wxt zip` wrote: run by `pnpm zip` right after it.
import AdmZip from 'adm-zip';
import fs from 'node:fs';
import path from 'node:path';
import { reviewStoreManifest, storePackageName } from './store-manifest';

const EXTENSION_DIR = path.resolve(import.meta.dirname, '..');
const OUTPUT_DIR = path.join(EXTENSION_DIR, '.output');

/** The version `wxt zip` released: WXT writes package.json's into the manifest and the file name. */
function releasedVersion(): string {
  const { version } = JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, 'package.json'), 'utf8')) as {
    version?: unknown;
  };
  if (typeof version !== 'string') throw new Error('apps/extension/package.json has no version');
  return version;
}

function main(): number {
  // Packages of earlier versions stay in .output (it is never cleaned): check this version's.
  const version = releasedVersion();
  const file = storePackageName(version);
  if (!fs.existsSync(path.join(OUTPUT_DIR, file))) {
    console.error(`${file} is not in ${OUTPUT_DIR}: run \`pnpm zip\`.`);
    return 1;
  }
  const zip = new AdmZip(path.join(OUTPUT_DIR, file));
  const entry = zip.getEntry('manifest.json');
  if (!entry) {
    console.error(`${file} has no manifest.json at its root.`);
    return 1;
  }
  const { errors, warnings } = reviewStoreManifest(JSON.parse(entry.getData().toString('utf8')), {
    readFile: (name) => zip.getEntry(name)?.getData() ?? null,
    version,
  });
  for (const warning of warnings) console.warn(`warning: ${warning}`);
  for (const error of errors) console.error(`error: ${error}`);
  if (errors.length > 0) return 1;
  console.log(
    `${file}: manifest ${version} has exactly the store permissions, no host access, and its icons.`,
  );
  return 0;
}

process.exitCode = main();
