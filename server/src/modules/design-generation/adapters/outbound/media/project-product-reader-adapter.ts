import { and, eq } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { products, projects } from '../../../../../shared/database/schema';
import { ProductMediaError, type ProductMediaService } from '../../../../product-media';
import type {
  OwnedProductMediaItem,
  OwnedProjectProductInfo,
  ProjectProductReader,
} from '../../../application/ports/project-product-reader';
import { SUPPORTED_DESIGN_IMAGE_MIMES, type DesignImageMime } from '../../../domain/media';

function isDesignImageMime(value: string): value is DesignImageMime {
  return (SUPPORTED_DESIGN_IMAGE_MIMES as readonly string[]).includes(value);
}

/**
 * Outbound adapter reading owner-scoped project + product metadata from PostgreSQL
 * and ready product images from the existing ProductMediaService.
 */
export class PostgresProjectProductReader implements ProjectProductReader {
  constructor(
    private readonly db: RecutDatabase,
    private readonly productMedia: Pick<ProductMediaService, 'listMedia'>,
  ) {}

  async findOwnedProjectProduct(
    ownerUserId: string,
    projectId: string,
  ): Promise<OwnedProjectProductInfo | undefined> {
    const [row] = await this.db
      .select({
        projectId: projects.id,
        projectTitle: projects.title,
        projectDescription: projects.description,
        productId: products.id,
        name: products.name,
        brand: products.brand,
        category: products.category,
      })
      .from(projects)
      .innerJoin(products, eq(products.projectId, projects.id))
      .where(and(eq(projects.id, projectId), eq(projects.ownerUserId, ownerUserId)))
      .limit(1);

    if (!row) return undefined;
    return Object.freeze({
      projectId: row.projectId,
      projectTitle: row.projectTitle,
      productId: row.productId,
      name: row.name,
      brand: row.brand,
      category: row.category,
      summary: row.projectDescription,
    });
  }

  async listOwnedProductMedia(
    ownerUserId: string,
    projectId: string,
  ): Promise<readonly OwnedProductMediaItem[]> {
    try {
      const views = await this.productMedia.listMedia(ownerUserId, projectId);
      return Object.freeze(
        views
          .filter(item => isDesignImageMime(item.mediaType))
          .map(item =>
            Object.freeze({
              id: item.id,
              projectId: item.projectId,
              productId: item.productId,
              role: item.role,
              mediaType: item.mediaType as DesignImageMime,
              sizeBytes: item.sizeBytes,
              sha256: item.sha256,
              width: item.width,
              height: item.height,
              originalFilename: item.originalFilename,
              createdAt: item.createdAt,
            }),
          ),
      );
    } catch (error) {
      if (error instanceof ProductMediaError && error.code === 'NOT_FOUND') {
        return Object.freeze([]);
      }
      throw error;
    }
  }
}

