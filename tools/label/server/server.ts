import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { createServer as createVite } from 'vite';
import { FixtureStore } from './fixture-store';
import { handleApi } from './routes';

export interface LabelServerOptions {
  readonly pagesDir: string;
  /** 0 picks a free port. */
  readonly port: number;
  readonly corpusFile?: string;
}

export interface LabelServer {
  readonly url: string;
  close(): Promise<void>;
}

/**
 * One process serves the API and the app: Vite runs in middleware mode, so
 * `pnpm label` is one command and one port. It listens on 127.0.0.1 only:
 * the API writes files.
 */
export async function startLabelServer(options: LabelServerOptions): Promise<LabelServer> {
  const store = await FixtureStore.open(options.pagesDir, options.corpusFile);
  const vite = await createVite({
    configFile: path.join(import.meta.dirname, '../vite.config.ts'),
    server: { middlewareMode: true },
    appType: 'spa',
    logLevel: 'warn',
  });

  const server: Server = createServer((req, res) => {
    void handleApi(req, res, store).then((handled) => {
      if (!handled) vite.middlewares(req, res);
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, '127.0.0.1', resolve);
  });
  const { port } = server.address() as AddressInfo; // listening on TCP, so the address is never a pipe name
  return {
    url: `http://127.0.0.1:${port}/`,
    async close() {
      await vite.close();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        }),
      );
    },
  };
}
