import type { PageLabels } from '@component-atlas/schema';
import {
  api,
  type ApiError,
  type AtomOverlay,
  type PageData,
  type PageSummary,
  type SaveResult,
} from '../shared/protocol';

/** A failed API call, with the server's message (labels validation errors included). */
export class ApiCallError extends Error {
  override readonly name = 'ApiCallError';

  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  // Response bodies are this package's own protocol types; the server validated what it sends.
  const body = (await response.json()) as T | ApiError;
  if (!response.ok) {
    const message =
      typeof body === 'object' && body !== null && 'error' in body ? body.error : response.statusText;
    throw new ApiCallError(response.status, message);
  }
  return body as T;
}

export const fetchPages = (): Promise<PageSummary[]> => call(api.pages);
export const fetchPage = (slug: string): Promise<PageData> => call(api.page(slug));
export const fetchAtoms = (slug: string): Promise<AtomOverlay> => call(api.atoms(slug));
export const saveLabels = (slug: string, labels: PageLabels): Promise<SaveResult> =>
  call(api.labels(slug), {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(labels),
  });
