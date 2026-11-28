import { DEFAULT_PAGES_DIR } from '@component-atlas/atlas';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { startLabelServer } from './server';

const USAGE = `Usage: pnpm label [--port 5178] [--pages <dir>]
Opens the labelling tool for fixtures/pages (or <dir>) at http://127.0.0.1:<port>/.`;

const DEFAULT_PORT = 5178;

async function main(): Promise<void> {
  let port = DEFAULT_PORT;
  let pagesDir = DEFAULT_PAGES_DIR;
  try {
    const { values } = parseArgs({ options: { port: { type: 'string' }, pages: { type: 'string' } } });
    if (values.port !== undefined) {
      port = Number(values.port);
      if (!Number.isInteger(port) || port < 0 || port > 65_535)
        throw new Error('--port must be a port number');
    }
    if (values.pages !== undefined) pagesDir = path.resolve(process.cwd(), values.pages);
  } catch (error) {
    console.error(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`);
    process.exitCode = 2;
    return;
  }

  const server = await startLabelServer({ pagesDir, port });
  console.log(
    `Atlas labels: ${server.url}  (labels are written to ${path.relative(process.cwd(), pagesDir) || pagesDir}/<slug>/labels.json; Ctrl+C stops)`,
  );
  const stop = () => void server.close().then(() => process.exit(0));
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

await main();
