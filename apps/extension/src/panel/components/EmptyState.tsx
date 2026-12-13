import { Icon } from '../ui';

/** Before the first scan of a page: what the panel does, and where to start. */
export function EmptyState() {
  return (
    <section className="empty-state" data-testid="empty-state">
      <span className="empty-state__icon">
        <Icon name="components" size={24} />
      </span>
      <h2 className="empty-state__title">No scan yet</h2>
      <p className="empty-state__text">
        Press <strong>Scan page</strong> to list the components this page repeats. Turn on{' '}
        <strong>Deep</strong> first for pages that load content as you scroll.
      </p>
    </section>
  );
}
