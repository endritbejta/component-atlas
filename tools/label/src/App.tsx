import { EditMode } from './EditMode';
import { ReviewMode } from './review/ReviewMode';
import { useRoute } from './route';

/** The two modes: the review workflow (the default) and the free editor. */
export function App() {
  const [route, navigate] = useRoute();
  return (
    <div className="app">
      <header className="app-header">
        <h1>Atlas labels</h1>
        <nav aria-label="Mode" className="modes">
          <a
            href="?"
            aria-current={route.view === 'review' ? 'page' : undefined}
            onClick={(event) => {
              event.preventDefault();
              navigate({ view: 'review', page: null });
            }}
          >
            Review
          </a>
          <a
            href={`?view=edit${route.page === null ? '' : `&page=${encodeURIComponent(route.page)}`}`}
            aria-current={route.view === 'edit' ? 'page' : undefined}
            onClick={(event) => {
              event.preventDefault();
              navigate({ view: 'edit', page: route.page });
            }}
          >
            Edit
          </a>
        </nav>
      </header>
      {route.view === 'edit' ? (
        <EditMode
          slug={route.page}
          onSlug={(slug) => {
            navigate({ view: 'edit', page: slug }, { replace: true });
          }}
        />
      ) : (
        <ReviewMode route={route} navigate={navigate} />
      )}
    </div>
  );
}
