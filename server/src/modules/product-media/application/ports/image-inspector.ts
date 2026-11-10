import type { MediaType } from '../../domain/model';

export interface InspectedImage {
  readonly mediaType: MediaType;
  readonly width: number;
  readonly height: number;
}

/**
 * Decodes an image without re-encoding it. Resolves undefined for unsupported or unreadable input;
 * the original bytes are never modified.
 */
export interface ImageInspector {
  inspect(bytes: Buffer): Promise<InspectedImage | undefined>;
}
