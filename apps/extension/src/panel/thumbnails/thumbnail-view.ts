import { firstThumbnail } from '@component-atlas/inventory';
import type { ThumbnailGap } from './errors';
import type { ThumbnailImage, ThumbnailState } from './thumbnail-session';

/** What a thumbnail slot shows: the image, or the reason there is none. Never nothing. */
export type ThumbnailView =
  | { readonly kind: 'image'; readonly image: ThumbnailImage }
  | { readonly kind: 'gap'; readonly gap: ThumbnailGap };

/**
 * The slot for a component (its member atoms, the medoid first; its default
 * variant's key) or a variant (its atoms; its own key). The first member atom
 * with an image wins; without one, a saved scan has nothing more to offer, and
 * a live one says what blocks every capture, else why this subject has none.
 */
export function thumbnailView(
  atoms: readonly string[],
  subjectKey: string,
  state: ThumbnailState,
  capturing: boolean,
): ThumbnailView {
  const image = firstThumbnail(atoms, (atomId) => state.images.get(atomId));
  if (image) return { kind: 'image', image };
  if (!capturing) return { kind: 'gap', gap: 'not_captured' };
  return { kind: 'gap', gap: state.blocked ?? state.gaps.get(subjectKey) ?? 'pending' };
}
