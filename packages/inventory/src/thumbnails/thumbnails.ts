import { THUMBNAIL_DATA_URI_PREFIX, type Component, type Variant } from '@component-atlas/schema';
import { toBase64 } from '../export/base64';

/**
 * Thumbnails belong to atoms (a captured instance's atom), so whatever the
 * user's overrides did to components, a component or variant finds its
 * thumbnail through its member atoms.
 */
export type ThumbnailLookup<Image> = (atomId: string) => Image | undefined;

/** The image of the first of `atomIds` that has one, in their order. */
export function firstThumbnail<Image>(
  atomIds: readonly string[],
  lookup: ThumbnailLookup<Image>,
): Image | undefined {
  for (const atomId of atomIds) {
    const image = lookup(atomId);
    if (image !== undefined) return image;
  }
  return undefined;
}

/** A component's thumbnail: the medoid's if there is one, else the next member atom's that has one. */
export const componentThumbnail = <Image>(
  component: Pick<Component, 'atoms'>,
  lookup: ThumbnailLookup<Image>,
): Image | undefined => firstThumbnail(component.atoms, lookup);

/** A variant's own thumbnail: of its most frequent atom first. */
export const variantThumbnail = <Image>(
  variant: Pick<Variant, 'atoms'>,
  lookup: ThumbnailLookup<Image>,
): Image | undefined => firstThumbnail(variant.atoms, lookup);

const dataUris = new WeakMap<Uint8Array, string>();

/**
 * A stored thumbnail as a `data:image/webp;base64,…` URI: what the export
 * embeds, and what the panel draws (a data URI needs no object URL to revoke).
 * Memoised per image, for as long as the image is held.
 */
export function thumbnailDataUri(data: Uint8Array): string {
  let uri = dataUris.get(data);
  if (uri === undefined) dataUris.set(data, (uri = `${THUMBNAIL_DATA_URI_PREFIX}${toBase64(data)}`));
  return uri;
}
