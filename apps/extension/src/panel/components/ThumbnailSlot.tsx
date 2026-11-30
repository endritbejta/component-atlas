import { thumbnailDataUri } from '@component-atlas/inventory';
import { GAP_COPY } from '../thumbnails/errors';
import type { ThumbnailImage } from '../thumbnails/thumbnail-session';
import type { ThumbnailView } from '../thumbnails/thumbnail-view';

interface ThumbnailSlotProps {
  view: ThumbnailView;
  /** `row`: a small box in the list; `detail`: as large as the panel allows. */
  size: 'row' | 'detail' | 'variant';
  /** What the image shows, for screen readers: the component's or variant's name. */
  label: string;
  /** Scrolls to the instance shown; omitted when no live page can. */
  onReveal?: ((image: ThumbnailImage) => void) | undefined;
}

/**
 * A thumbnail, or the reason there is none. The image is a lazily decoded
 * data URI, so a list row costs nothing until it scrolls into the panel.
 */
export function ThumbnailSlot({ view, size, label, onReveal }: ThumbnailSlotProps) {
  if (view.kind === 'gap') {
    return (
      <span
        className={`thumb thumb--${size} thumb--placeholder`}
        role="img"
        aria-label={`${label}: no thumbnail. ${GAP_COPY[view.gap]}`}
        title={GAP_COPY[view.gap]}
        data-testid="thumbnail-placeholder"
        data-reason={view.gap}
      >
        {size === 'row' ? '' : GAP_COPY[view.gap]}
      </span>
    );
  }
  const { image } = view;
  const picture = (
    <img
      src={thumbnailDataUri(image.data)}
      alt={label}
      width={image.width}
      height={image.height}
      loading="lazy"
      decoding="async"
    />
  );
  const title = image.partial ? 'The part of a larger instance that was in view' : undefined;
  if (!onReveal) {
    return (
      <span className={`thumb thumb--${size}`} title={title} data-testid="thumbnail" data-node={image.node}>
        {picture}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`thumb thumb--${size}`}
      title={title ?? 'Scroll to this instance on the page'}
      data-testid="thumbnail"
      data-node={image.node}
      onClick={(event) => {
        event.stopPropagation(); // a row click pins; this one only reveals
        onReveal(image);
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
      }}
    >
      {picture}
    </button>
  );
}
