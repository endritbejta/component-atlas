// Checks the store package `wxt zip` wrote: run by `pnpm zip` right after it.
import AdmZip from 'adm-zip';
import fs from 'node:fs';
import path from 'node:path';
import { reviewStoreManifest } from './store-manifest';

const OUTPUT_DIR = path.resolve(import.meta.dirname, '../.output');

function main(): number {
  const packages = fs.readdirSync(OUTPUT_DIR).filter((file) => file.endsWith('-chrome.zip'));
  if (packages.length !== 1) {
    console.error(`Expected one *-chrome.zip in ${OUTPUT_DIR}, found ${packages.length}: run \`pnpm zip\`.`);
    return 1;
  }
  const [file = ''] = packages;
  const zip = new AdmZip(path.join(OUTPUT_DIR, file));
  const entry = zip.getEntry('manifest.json');
  if (!entry) {
    console.error(`${file} has no manifest.json at its root.`);
    return 1;
  }
  const { errors, warnings } = reviewStoreManifest(
    JSON.parse(entry.getData().toString('utf8')),
    (name) => zip.getEntry(name)?.getData() ?? null,
  );
  for (const warning of warnings) console.warn(`warning: ${warning}`);
  for (const error of errors) console.error(`error: ${error}`);
  if (errors.length > 0) return 1;
  console.log(`${file}: manifest has exactly the store permissions, no host access, and its icons.`);
  return 0;
}

process.exitCode = main();
