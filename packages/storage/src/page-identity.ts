/**
 * Which page and site a URL belongs to. A page is its origin and path: query
 * and fragment are dropped (plan §7: "query and hash stripped"), so
 * `/shoes?sort=price` and `/shoes#top` share a history, and no query string,
 * which can hold personal data, is ever stored. Local files have an opaque
 * origin, so they share the site `file://`.
 */
export interface PageIdentity {
  /** `https://shop.example.com/category/shoes` */
  readonly key: string;
  /** `https://shop.example.com` */
  readonly origin: string;
}

const FILE_ORIGIN = 'file://';

/** Null for URLs that are not a scannable page (`about:blank`, `chrome://`, junk). */
export function pageIdentity(url: string): PageIdentity | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol === 'file:') return { key: `${FILE_ORIGIN}${parsed.pathname}`, origin: FILE_ORIGIN };
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  // `/shoes/` and `/shoes` are one page on nearly every site; the root keeps its slash.
  const path = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, '') : parsed.pathname;
  return { key: `${parsed.origin}${path}`, origin: parsed.origin };
}
