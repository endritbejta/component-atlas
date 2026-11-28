import { useCallback, useEffect, useRef, useState } from 'react';
import type { PageData, PageSummary } from '../shared/protocol';
import { fetchPage, fetchPages } from './api';
import { Editor } from './Editor';

const pageFromUrl = (): string | null => new URLSearchParams(window.location.search).get('page');

/** Page picker and loader; the page is in the URL (`?page=<slug>`) so reloads keep it. */
export function App() {
  const [pages, setPages] = useState<PageSummary[] | null>(null);
  const [slug, setSlug] = useState<string | null>(pageFromUrl);
  // Each result is kept with the slug it belongs to, so a page switch shows "Loading" without a reset in the effect.
  const [loaded, setLoaded] = useState<{ slug: string; data: PageData } | null>(null);
  const [failure, setFailure] = useState<{ slug: string | null; error: string } | null>(null);
  const dirty = useRef(false);

  useEffect(() => {
    fetchPages().then(
      (list) => {
        setPages(list);
        setSlug((current) => current ?? list[0]?.slug ?? null);
      },
      (e: unknown) => {
        setFailure({ slug: null, error: String(e) });
      },
    );
  }, []);

  useEffect(() => {
    if (!slug) return;
    const url = new URL(window.location.href);
    url.searchParams.set('page', slug);
    window.history.replaceState(null, '', url);
    let current = true;
    fetchPage(slug).then(
      (page) => {
        if (current) setLoaded({ slug, data: page });
      },
      (e: unknown) => {
        if (current) setFailure({ slug, error: e instanceof Error ? e.message : String(e) });
      },
    );
    return () => {
      current = false;
    };
  }, [slug]);

  const data = loaded?.slug === slug ? loaded.data : null;
  const error = failure && (failure.slug === null || failure.slug === slug) ? failure.error : null;

  const onDirtyChange = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);

  const choose = (next: string) => {
    if (dirty.current && !window.confirm('Discard unsaved label changes?')) return;
    dirty.current = false;
    setSlug(next);
  };

  return (
    <div className="app">
      <header className="app-header">
        <h1>Atlas labels</h1>
        <select
          aria-label="Page"
          value={slug ?? ''}
          onChange={(event) => {
            choose(event.target.value);
          }}
        >
          {pages?.map((page) => (
            <option key={page.slug} value={page.slug}>
              {page.slug}
              {page.split ? ` · ${page.split}` : ''}
              {page.status ? ` · ${page.status} (${page.components})` : ' · unlabelled'}
            </option>
          ))}
        </select>
        {data && (
          <a href={data.url} target="_blank" rel="noreferrer" className="url">
            {data.url}
          </a>
        )}
      </header>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <p className="hint">Loading…</p>}
      {data && <Editor key={data.slug} data={data} onDirtyChange={onDirtyChange} />}
    </div>
  );
}
