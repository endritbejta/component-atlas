import type { PageLabels } from '@component-atlas/schema';
import {
  api,
  type AddComponentBody,
  type AddComponentResult,
  type ApiError,
  type AtomOverlay,
  type NamesData,
  type PageData,
  type PageSummary,
  type ReviewOverview,
  type ReviewPageData,
  type ReviewSaveBody,
  type ReviewSaveResult,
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

const send = <T>(url: string, method: 'PUT' | 'POST', body: unknown): Promise<T> =>
  call(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const fetchPages = (): Promise<PageSummary[]> => call(api.pages);
export const fetchPage = (slug: string): Promise<PageData> => call(api.page(slug));
export const fetchAtoms = (slug: string): Promise<AtomOverlay> => call(api.atoms(slug));
export const saveLabels = (slug: string, labels: PageLabels): Promise<SaveResult> =>
  send(api.labels(slug), 'PUT', labels);

export const fetchReviewOverview = (): Promise<ReviewOverview> => call(api.reviewOverview);
export const fetchReview = (slug: string): Promise<ReviewPageData> => call(api.review(slug));
export const saveReview = (slug: string, body: ReviewSaveBody): Promise<ReviewSaveResult> =>
  send(api.review(slug), 'PUT', body);
export const addComponent = (slug: string, body: AddComponentBody): Promise<AddComponentResult> =>
  send(api.addComponent(slug), 'POST', body);
export const fetchNames = (slug: string): Promise<NamesData> => call(api.names(slug));
