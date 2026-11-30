import { THUMBNAIL_ENCODING } from '../../config';
import type { PixelRect, Size } from './crop';
import { CaptureError } from './errors';

/** A decoded capture that thumbnails are cut from. Close it when done: it holds the whole bitmap. */
export interface DecodedCapture extends Size {
  /** The pixels of `rect`, scaled to `size` and encoded as THUMBNAIL_ENCODING. */
  crop(rect: PixelRect, size: Size): Promise<Uint8Array<ArrayBuffer>>;
  close(): void;
}

/**
 * Decodes a capture. Decoding (`createImageBitmap` on a Blob) and encoding
 * (`convertToBlob`) both run off the main thread; what is left on it, the
 * cropped and scaled draw of a thumbnail-sized bitmap, takes well under a
 * millisecond, so the panel stays responsive.
 * @throws CaptureError `image_failed`
 */
export async function decodeCapture(image: Blob): Promise<DecodedCapture> {
  const bitmap = await createImageBitmap(image).catch((error: unknown) => {
    throw new CaptureError('image_failed', 'The capture could not be decoded.', { cause: error });
  });
  return {
    width: bitmap.width,
    height: bitmap.height,
    crop: async (rect, size) => {
      try {
        const canvas = new OffscreenCanvas(size.width, size.height);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('No 2D context');
        context.imageSmoothingQuality = 'high';
        context.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height, 0, 0, size.width, size.height);
        const { mime, quality } = THUMBNAIL_ENCODING;
        const blob = await canvas.convertToBlob({ type: mime, quality });
        // A browser without a WebP encoder falls back to PNG rather than failing.
        if (blob.type !== mime) throw new Error(`Encoded as ${blob.type}, not ${mime}`);
        return new Uint8Array(await blob.arrayBuffer());
      } catch (error) {
        throw new CaptureError('image_failed', 'A thumbnail could not be encoded.', { cause: error });
      }
    },
    close: () => {
      bitmap.close();
    },
  };
}
