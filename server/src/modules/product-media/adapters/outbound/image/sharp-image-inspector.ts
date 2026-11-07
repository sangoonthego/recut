import sharp from 'sharp';
import type { ImageInspector, InspectedImage } from '../../../application/ports/image-inspector';
import type { MediaType } from '../../../domain/model';

const FORMATS: Readonly<Record<string, MediaType | undefined>> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

/** Guards decoder memory; larger images are reported as unreadable. */
const MAX_INPUT_PIXELS = 40_000_000;

/**
 * Reads header metadata and forces a full decode without writing output. Both calls use fresh pipelines, and
 * the uploaded bytes are never re-encoded or stripped.
 */
export class SharpImageInspector implements ImageInspector {
  async inspect(bytes: Buffer): Promise<InspectedImage | undefined> {
    try {
      const metadata = await sharp(bytes, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS }).metadata();
      const mediaType = FORMATS[metadata.format ?? ''];
      if (mediaType === undefined || !metadata.width || !metadata.height) return undefined;
      await sharp(bytes, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS }).stats();
      return { mediaType, width: metadata.width, height: metadata.height };
    } catch {
      return undefined;
    }
  }
}
