import type { ProductImageAsset } from '../../domain/model';

export type { ProductImageAsset };

/** Reads the owner's ready product images for the project. Ownership failures must propagate unchanged. */
export interface ProductImageSource {
  listImages(ownerId: string, projectId: string): Promise<readonly ProductImageAsset[]>;
}
