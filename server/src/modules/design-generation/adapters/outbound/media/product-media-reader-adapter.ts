import {
  ProductMediaError,
  type ProductMediaService,
} from '../../../../product-media';
import type {
  AuthorizedProductMediaBytes,
  ProductMediaReader,
} from '../../../application/ports/product-media-reader';
import { DesignCampaignError } from '../../../domain/campaign/campaign-errors';
import { SUPPORTED_DESIGN_IMAGE_MIMES, sha256Hex, type DesignImageMime } from '../../../domain/media';

function isDesignImageMime(value: string): value is DesignImageMime {
  return (SUPPORTED_DESIGN_IMAGE_MIMES as readonly string[]).includes(value);
}

/**
 * Outbound adapter reading authorized product image bytes through the existing
 * authenticated ProductMediaService without touching raw filesystem paths or remote URLs.
 */
export class ProductMediaReaderAdapter implements ProductMediaReader {
  constructor(private readonly productMediaService: Pick<ProductMediaService, 'getContent'>) {}

  async readOwnedMedia(input: {
    readonly ownerUserId: string;
    readonly projectId: string;
    readonly mediaId: string;
  }): Promise<AuthorizedProductMediaBytes | undefined> {
    let loaded: Awaited<ReturnType<ProductMediaService['getContent']>>;
    try {
      loaded = await this.productMediaService.getContent(input.ownerUserId, input.mediaId);
    } catch (error) {
      if (error instanceof ProductMediaError && error.code === 'NOT_FOUND') {
        return undefined;
      }
      throw error;
    }

    if (loaded.media.projectId !== input.projectId) {
      return undefined;
    }
    if (!isDesignImageMime(loaded.media.mediaType)) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_MEDIA_MISMATCH',
        `Unsupported product media MIME type: ${loaded.media.mediaType}.`,
      );
    }
    const actualSha = sha256Hex(loaded.bytes);
    if (actualSha !== loaded.media.sha256 || loaded.bytes.byteLength !== loaded.media.sizeBytes) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_MEDIA_MISMATCH',
        `Product media ${input.mediaId} bytes failed checksum or length verification.`,
      );
    }

    return Object.freeze({
      mediaId: loaded.media.id,
      assetId: loaded.media.id,
      projectId: loaded.media.projectId,
      mime: loaded.media.mediaType,
      sha256: loaded.media.sha256,
      sizeBytes: loaded.media.sizeBytes,
      bytes: loaded.bytes,
    });
  }
}
