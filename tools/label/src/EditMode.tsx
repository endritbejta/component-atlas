import { useCallback, useEffect, useRef, useState } from 'react';
import type { PageData, PageSummary } from '../shared/protocol';
import { fetchPage, fetchPages } from './api';
import { Editor } from './Editor';

export interface EditModeProps {
  readonly slug: string | null;
  /** Records the page in the URL, so reloads keep it. */
  readonly onSlug: (slug: string) => void;
}

/** The free editor: a page picker and the labelling editor, for pages without labels or edits outside a review. */
export function EditMode({ slug: chosen, onSlug }: EditModeProps) {
  const [pages, setPages] = useState<PageSummary[] | null>(null);
  // Without a page in the URL, the first page of the list.
  const slug = chosen ?? pages?.[0]?.slug ?? null;
  // Each result is kept with the slug it belongs to, so a page switch shows "Loading" without a reset in the effect.
  const [loaded, setLoaded] = useState<{ slug: string; data: PageData } | null>(null);
  const [failure, setFailure] = useState<{ slug: string | null; error: string } | null>(null);
  const dirty = useRef(false);

  useEffect(() => {
    fetchPages().then(
      (list) => {
        setPages(list);
      },
      (e: unknown) => {
        setFailure({ slug: null, error: String(e) });
      },
    );
  }, []);

  useEffect(() => {
    if (!slug) return;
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
    onSlug(next);
  };

  return (
    <>
      <div className="mode-bar">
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
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <p className="hint">Loading…</p>}
      {data && <Editor key={data.slug} data={data} onDirtyChange={onDirtyChange} />}
    </>
  );
}
