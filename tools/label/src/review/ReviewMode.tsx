import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ReviewPageData, ReviewPageSummary } from '../../shared/protocol';
import { suggestedOrder } from '../../shared/review-queue';
import { fetchReview, fetchReviewOverview } from '../api';
import type { Route } from '../route';
import { Overview } from './Overview';
import { PageReview } from './PageReview';

export interface ReviewModeProps {
  readonly route: Extract<Route, { view: 'review' }>;
  readonly navigate: (route: Route) => void;
}

/** The review workflow: the page list with progress, or one page under review. */
export function ReviewMode({ route, navigate }: ReviewModeProps) {
  const [pages, setPages] = useState<readonly ReviewPageSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Bumped to refetch progress when the reviewer comes back to the list.
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;
    fetchReviewOverview().then(
      (overview) => {
        if (current) setPages(suggestedOrder(overview.pages));
      },
      (e: unknown) => {
        if (current) setError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      current = false;
    };
  }, [version]);

  const order = useMemo(() => pages?.map((page) => page.slug) ?? [], [pages]);
  const open = useCallback(
    (slug: string) => {
      navigate({ view: 'review', page: slug, step: 'labels' });
    },
    [navigate],
  );
  const toOverview = useCallback(() => {
    setVersion((v) => v + 1);
    navigate({ view: 'review', page: null });
  }, [navigate]);

  if (error !== null) {
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  }
  if (route.page === null) {
    return pages === null ? <p className="hint">Loading…</p> : <Overview pages={pages} onOpen={open} />;
  }
  return (
    <PageLoader
      key={route.page}
      slug={route.page}
      render={(data) => (
        <PageReview
          data={data}
          step={route.step}
          order={order}
          onStep={(step) => {
            navigate({ view: 'review', page: data.page.slug, step });
          }}
          onPage={open}
          onOverview={toOverview}
        />
      )}
    />
  );
}

/** Fetches one page's review data; the child mounts once it has it, so its state starts from the data. */
function PageLoader({
  slug,
  render,
}: {
  readonly slug: string;
  readonly render: (data: ReviewPageData) => ReactNode;
}) {
  const [data, setData] = useState<ReviewPageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    fetchReview(slug).then(
      (loaded) => {
        if (current) setData(loaded);
      },
      (e: unknown) => {
        if (current) setError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      current = false;
    };
  }, [slug]);
  if (error !== null) {
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  }
  return data === null ? <p className="hint">Loading {slug}…</p> : render(data);
}
