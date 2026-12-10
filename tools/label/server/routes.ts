import { AtlasError } from '@component-atlas/atlas';
import { createReadStream } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ApiError } from '../shared/protocol';
import { NotFoundError, type FixtureStore } from './fixture-store';
import { BadRequestError } from './requests';
import type { ReviewService } from './review-service';

/** Largest body accepted: a review save carries the labels twice (current and draft); real ones are under 1 MB. */
const MAX_BODY_BYTES = 5 * 1024 * 1024;

/**
 * The JSON API under /api. Returns false for any other path, which the
 * server hands to Vite. Expected failures map to 4xx with a message the app
 * shows; anything else is a 500 and is logged.
 */
export async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
  store: FixtureStore,
  review: ReviewService,
): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (!url.pathname.startsWith('/api/')) return false;
  const [, , resource, rawSlug, sub, ...rest] = url.pathname.split('/');
  try {
    const method = req.method ?? 'GET';
    if (resource === 'review' && rawSlug === undefined)
      return await expect(method, 'GET', () => sendJson(res, 200, review.overview()));
    if (resource !== 'pages' || rest.length > 0) throw new NotFoundError(`No route ${url.pathname}`);
    const slug = rawSlug === undefined ? undefined : decodeSlug(rawSlug);

    if (slug === undefined || slug === '')
      return await expect(method, 'GET', () => sendJson(res, 200, store.list()));
    if (sub === undefined) return await expect(method, 'GET', () => sendJson(res, 200, store.page(slug)));
    switch (sub) {
      case 'atoms':
        return await expect(method, 'GET', () => sendJson(res, 200, store.atoms(slug)));
      case 'labels':
        return await expect(method, 'PUT', async () =>
          sendJson(res, 200, store.saveLabels(slug, await readJson(req))),
        );
      case 'review':
        if (method === 'GET') return await expect(method, 'GET', () => sendJson(res, 200, review.open(slug)));
        return await expect(method, 'PUT', async () =>
          sendJson(res, 200, review.save(slug, await readJson(req))),
        );
      case 'add-component':
        return await expect(method, 'POST', async () =>
          sendJson(res, 200, review.addComponent(slug, await readJson(req))),
        );
      case 'names':
        return await expect(method, 'GET', () => sendJson(res, 200, review.names(slug)));
      case 'screenshot.jpg':
        return await expect(method, 'GET', async () =>
          sendFile(res, await store.screenshotPath(slug), 'image/jpeg'),
        );
      default:
        throw new NotFoundError(`No route ${url.pathname}`);
    }
  } catch (error) {
    await sendError(res, error);
    return true;
  }
}

async function expect(method: string, allowed: string, run: () => Promise<void>): Promise<true> {
  if (method !== allowed) throw new BadRequestError(`Use ${allowed}`);
  await run();
  return true;
}

function decodeSlug(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new BadRequestError(`Malformed page name ${raw}`);
  }
}

async function sendJson(res: ServerResponse, status: number, body: Promise<unknown>): Promise<void> {
  const text = JSON.stringify(await body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(text);
}

function sendFile(res: ServerResponse, file: string, type: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const stream = createReadStream(file);
    stream.once('open', () => {
      res.writeHead(200, { 'content-type': type, 'cache-control': 'max-age=3600' });
      stream.pipe(res);
    });
    stream.once('error', (error) => {
      reject(new NotFoundError(`Cannot read ${file}`, { cause: error }));
    });
    stream.once('end', () => {
      resolve();
    });
  });
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new BadRequestError('Body too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new BadRequestError('Body is not JSON');
  }
}

/** Expected failures are the client's to fix (4xx); a step asked for out of order is a conflict (409). */
function statusOf(error: unknown): number {
  if (error instanceof NotFoundError) return 404;
  if (error instanceof AtlasError) return error.code === 'review_out_of_order' ? 409 : 400;
  if (error instanceof BadRequestError) return 400;
  return 500;
}

async function sendError(res: ServerResponse, error: unknown): Promise<void> {
  const status = statusOf(error);
  if (status === 500) console.error(error);
  const body: ApiError = { error: error instanceof Error ? error.message : String(error) };
  if (res.headersSent) {
    res.destroy();
    return;
  }
  await sendJson(res, status, Promise.resolve(body));
}
