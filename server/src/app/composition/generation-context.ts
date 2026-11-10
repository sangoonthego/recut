import { inspectGenerationContext } from '../../../../contracts/generation-context';
import {
  GenerationContextService,
  type ApprovedPipelineReader,
  type JsonObject,
  type ProductImageAsset,
  type ProductImageSource,
} from '../../modules/generation-context';

type StateRead = (ownerId: string, projectId: string) => Promise<unknown> | unknown;

/** Existing, unchanged service reads that already enforce ownership and return the approved states. */
export interface PipelineStateReads {
  readonly creativeAngle: { getState: StateRead };
  readonly controlScript: { getState: StateRead };
}

/** Structural adapter target for ProductMediaService without coupling generation-context to product-media. */
export interface GenerationImageReader {
  listGenerationImages(ownerUserId: string, projectId: string): Promise<readonly ProductImageAsset[]>;
}

export interface CreateGenerationContextServiceOptions {
  readonly now?: () => Date;
  readonly images?: ProductImageSource;
  readonly productMedia?: GenerationImageReader;
}

export function adaptProductMediaToImageSource(productMedia: GenerationImageReader): ProductImageSource {
  return {
    listImages: (ownerId, projectId) => productMedia.listGenerationImages(ownerId, projectId),
  };
}

/**
 * Binds the module's reader port to the two existing state reads and its validator port to the frozen
 * contract inspector. The reads are sequential and not one transaction: a confirmation between them
 * surfaces as a stale/relationship issue in the report, never as a silently merged context.
 */
export function createGenerationContextService(
  reads: PipelineStateReads,
  options: CreateGenerationContextServiceOptions = {},
): GenerationContextService {
  const reader: ApprovedPipelineReader = {
    async read(ownerId, projectId) {
      const angleState = await reads.creativeAngle.getState(ownerId, projectId);
      const scriptState = await reads.controlScript.getState(ownerId, projectId);
      return { angleState: angleState as JsonObject, scriptState: scriptState as JsonObject };
    },
  };
  const images = options.images ?? (options.productMedia ? adaptProductMediaToImageSource(options.productMedia) : undefined);
  return new GenerationContextService(reader, { inspect: inspectGenerationContext }, { now: options.now, images });
}
