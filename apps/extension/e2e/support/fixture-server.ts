import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

export const FIXTURES_DIR = path.join(import.meta.dirname, '../fixtures');
/** The repo's shared synthetic pages (fixtures/synthetic), also used by the capture tests. */
export const SYNTHETIC_DIR = path.resolve(import.meta.dirname, '../../../../fixtures/synthetic');

/** Serves one fixture file for every request, on all interfaces (so both 127.0.0.1 and localhost work). */
export async function serveFixture(file: string, dir = FIXTURES_DIR) {
  const body = fs.readFileSync(path.join(dir, file));
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' }).end(body);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, resolve);
  });
  const { port } = server.address() as AddressInfo; // a TCP server always has an AddressInfo
  return {
    url: `http://127.0.0.1:${port}/`,
    /** Same server under another origin. */
    otherOriginUrl: `http://localhost:${port}/`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections(); // browsers keep connections alive, which would hold close() open
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      }),
  };
}
