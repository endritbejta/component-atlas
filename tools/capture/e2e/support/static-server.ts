import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { REPO_ROOT } from '../../src';

export const SYNTHETIC_DIR = path.join(REPO_ROOT, 'fixtures/synthetic');

/** Serves fixtures/synthetic over HTTP, so pages load like real sites (file:// has quirks of its own). */
export async function serveSynthetic() {
  const server = http.createServer((request, response) => {
    const name = path.basename(new URL(request.url ?? '/', 'http://localhost').pathname);
    fs.readFile(path.join(SYNTHETIC_DIR, name)).then(
      (body) => response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body),
      () => response.writeHead(404).end(),
    );
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address() as AddressInfo; // a TCP server always has an AddressInfo
  return {
    url: (file: string) => `http://127.0.0.1:${port}/${file}`,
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
