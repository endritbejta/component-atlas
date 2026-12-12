import { useCallback, useEffect, useState } from 'react';

/**
 * Where the app is, kept in the URL so a reload or a bookmark resumes there:
 * `?` is the review overview, `?page=<slug>` reviews a page (`&step=names`
 * for its name verdicts), `?view=edit&page=<slug>` is the free editor.
 */
export type Route =
  | { readonly view: 'review'; readonly page: null }
  | { readonly view: 'review'; readonly page: string; readonly step: ReviewStep }
  | { readonly view: 'edit'; readonly page: string | null };

export type ReviewStep = 'labels' | 'names';

export function parseRoute(search: string): Route {
  const params = new URLSearchParams(search);
  const page = params.get('page');
  if (params.get('view') === 'edit') return { view: 'edit', page };
  if (page === null) return { view: 'review', page: null };
  return { view: 'review', page, step: params.get('step') === 'names' ? 'names' : 'labels' };
}

export function routeSearch(route: Route): string {
  const params = new URLSearchParams();
  if (route.view === 'edit') params.set('view', 'edit');
  if (route.page !== null) params.set('page', route.page);
  if (route.view === 'review' && route.page !== null && route.step === 'names') params.set('step', 'names');
  const search = params.toString();
  return search === '' ? '' : `?${search}`;
}

/** The current route and a navigator; browser back and forward work. */
export function useRoute(): readonly [Route, (route: Route, options?: { replace?: boolean }) => void] {
  const [route, setRoute] = useState(() => parseRoute(window.location.search));
  useEffect(() => {
    const onPop = () => {
      setRoute(parseRoute(window.location.search));
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
    };
  }, []);
  const navigate = useCallback((next: Route, options: { replace?: boolean } = {}) => {
    const url = `${window.location.pathname}${routeSearch(next)}`;
    if (options.replace) window.history.replaceState(null, '', url);
    else window.history.pushState(null, '', url);
    setRoute(next);
  }, []);
  return [route, navigate];
}
