import {
  api,
  type AddComponentBody,
  type AddComponentResult,
  type ApiError,
  type NamesData,
  type ReviewPageData,
  type ReviewSaveBody,
  type ReviewSaveResult,
} from '../shared/protocol';

/**
 * The review routes of the labelling server that a review pass needs: the
 * same ones the app calls, so a scripted review is validated and written
 * exactly like one done by hand.
 */
export interface ReviewApi {
  open(slug: string): Promise<ReviewPageData>;
  save(slug: string, body: ReviewSaveBody): Promise<ReviewSaveResult>;
  addComponent(slug: string, body: AddComponentBody): Promise<AddComponentResult>;
  names(slug: string): Promise<NamesData>;
}

/** A call the server refused or could not answer, with its message (a validation error names the problem). */
export class ReviewApiError extends Error {
  override readonly name = 'ReviewApiError';

  constructor(
    readonly status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** The server's review routes over HTTP, at `baseUrl` (`pnpm label`'s address). */
export function httpReviewApi(baseUrl: string): ReviewApi {
  const call = async <T>(route: string, init?: RequestInit): Promise<T> => {
    const url = new URL(route, baseUrl);
    let response: Response;
    try {
      response = await fetch(url, init);
    } catch (error) {
      throw new ReviewApiError(
        0,
        `cannot reach the labelling server at ${url.origin} (is pnpm label running?)`,
        {
          cause: error,
        },
      );
    }
    // Bodies are this package's own protocol types; the server validated what it sends.
    const body = (await response.json()) as T | ApiError;
    if (!response.ok) {
      const message =
        typeof body === 'object' && body !== null && 'error' in body ? body.error : response.statusText;
      throw new ReviewApiError(response.status, message);
    }
    return body as T;
  };
  const send = <T>(route: string, method: 'PUT' | 'POST', body: unknown): Promise<T> =>
    call(route, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  return {
    open: (slug) => call(api.review(slug)),
    save: (slug, body) => send(api.review(slug), 'PUT', body),
    addComponent: (slug, body) => send(api.addComponent(slug), 'POST', body),
    names: (slug) => call(api.names(slug)),
  };
}
