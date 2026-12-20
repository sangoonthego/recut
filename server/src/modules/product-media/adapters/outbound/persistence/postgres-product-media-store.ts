import { and, asc, count, eq, lt, notInArray, or, sql } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { assets, productMedia, products, projects } from '../../../../../shared/database/schema';
import { ProductMediaError } from '../../../domain/errors';
import type {
  MediaAssetStatus, MediaRecord, NewMediaRow, OrphanCriteria, OrphanedAssetRecord, PendingAssetRecord, ProductMediaStore,
  ProductMediaTransaction, ProductRecord, PurgeFailure,
} from '../../../application/ports/product-media-store';
import { PRODUCT_MEDIA_ROLES, SUPPORTED_MEDIA_TYPES, type MediaType, type Money, type ProductMediaRole } from '../../../domain/model';

type Transaction = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
type Executor = RecutDatabase | Transaction;

const mediaSelection = {
  id: productMedia.id,
  productId: productMedia.productId,
  assetId: productMedia.assetId,
  role: productMedia.role,
  sortOrder: productMedia.sortOrder,
  idempotencyKey: productMedia.idempotencyKey,
  createdAt: productMedia.createdAt,
  projectId: assets.projectId,
  mimeType: assets.mimeType,
  sizeBytes: assets.sizeBytes,
  checksum: assets.checksum,
  width: assets.width,
  height: assets.height,
  originalFilename: assets.originalFilename,
  assetStatus: assets.status,
  storageKey: assets.storageKey,
};

type MediaRow = Awaited<ReturnType<typeof selectMediaRows>>[number];

function selectMediaRows(executor: Executor) {
  return executor.select(mediaSelection).from(productMedia).innerJoin(assets, eq(assets.id, productMedia.assetId));
}

function isMediaType(value: string): value is MediaType {
  return (SUPPORTED_MEDIA_TYPES as readonly string[]).includes(value);
}

function isRole(value: string | null): value is ProductMediaRole {
  return value !== null && (PRODUCT_MEDIA_ROLES as readonly string[]).includes(value);
}

function toProduct(row: typeof products.$inferSelect): ProductRecord {
  const price: Money | undefined = row.priceAmount === null || row.priceCurrency === null
    ? undefined : { amount: Number(row.priceAmount), currency: row.priceCurrency };
  return { id: row.id, projectId: row.projectId, price, updatedAt: row.updatedAt };
}

function toMedia(row: MediaRow): MediaRecord {
  if (!isMediaType(row.mimeType)) throw new Error('Unexpected stored media type.');
  if (!isRole(row.role)) throw new Error('Unexpected stored media role.');
  return {
    id: row.id,
    projectId: row.projectId,
    productId: row.productId,
    assetId: row.assetId,
    role: row.role,
    sortOrder: row.sortOrder ?? 0,
    idempotencyKey: row.idempotencyKey,
    mediaType: row.mimeType,
    sizeBytes: Number(row.sizeBytes),
    sha256: row.checksum ?? '',
    width: row.width ?? 0,
    height: row.height ?? 0,
    originalFilename: row.originalFilename,
    assetStatus: (row.assetStatus ?? 'failed') as MediaAssetStatus,
    storageKey: row.storageKey,
    createdAt: row.createdAt,
  };
}

const PINNED_MEDIA_CONSTRAINTS = new Set<string>([
  'design_campaigns_primary_media_id_product_media_id_fk',
  'design_pinned_references_asset_id_assets_id_fk',
  'design_asset_versions_artifact_asset_id_assets_id_fk',
  'design_asset_versions_thumbnail_asset_id_assets_id_fk',
]);

function extractPgConstraintError(error: unknown): { readonly code?: string; readonly constraint?: string } {
  const visited = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === 'object' && !visited.has(current)) {
    visited.add(current);
    const rec = current as Record<string, unknown>;
    if (typeof rec.code === 'string') {
      return {
        code: rec.code,
        constraint: typeof rec.constraint === 'string' ? rec.constraint : undefined,
      };
    }
    current = rec.cause;
  }
  return {};
}

function isPinnedMediaReferenceError(error: unknown): { readonly matched: boolean; readonly constraint?: string } {
  const { code, constraint } = extractPgConstraintError(error);
  if ((code !== '23001' && code !== '23503') || !constraint) {
    return { matched: false };
  }
  if (
    PINNED_MEDIA_CONSTRAINTS.has(constraint)
    || constraint.endsWith('_product_media_id_fk')
    || constraint.endsWith('_assets_id_fk')
  ) {
    return { matched: true, constraint };
  }
  return { matched: false };
}

/** Transaction-scoped operations. Read-then-write methods rely on the product row lock taken first. */
class SqlProductMediaOperations implements ProductMediaTransaction {
  constructor(protected readonly executor: Executor) {}

  async lockProduct(productId: string): Promise<ProductRecord | undefined> {
    const [row] = await this.executor.select().from(products).where(eq(products.id, productId)).for('update');
    return row ? toProduct(row) : undefined;
  }

  async setProductPrice(productId: string, price: Money | undefined, updatedAt: Date): Promise<void> {
    await this.executor.update(products).set({
      priceAmount: price?.amount ?? null,
      priceCurrency: price?.currency ?? null,
      updatedAt,
    }).where(eq(products.id, productId));
  }

  async findMediaByIdempotencyKey(productId: string, idempotencyKey: string): Promise<MediaRecord | undefined> {
    const [row] = await selectMediaRows(this.executor)
      .where(and(eq(productMedia.productId, productId), eq(productMedia.idempotencyKey, idempotencyKey))).limit(1);
    return row ? toMedia(row) : undefined;
  }

  async countMedia(productId: string): Promise<number> {
    const [row] = await this.executor.select({ value: count() }).from(productMedia)
      .where(eq(productMedia.productId, productId));
    return Number(row?.value ?? 0);
  }

  async findHeroMediaId(productId: string): Promise<string | undefined> {
    const [row] = await this.executor.select({ id: productMedia.id }).from(productMedia)
      .where(and(eq(productMedia.productId, productId), eq(productMedia.role, 'hero'))).limit(1);
    return row?.id;
  }

  async lockMedia(mediaId: string): Promise<MediaRecord | undefined> {
    const [locked] = await this.executor.select({ id: productMedia.id }).from(productMedia)
      .where(eq(productMedia.id, mediaId)).for('update');
    if (!locked) return undefined;
    const [row] = await selectMediaRows(this.executor).where(eq(productMedia.id, mediaId)).limit(1);
    return row ? toMedia(row) : undefined;
  }

  async insertMedia(row: NewMediaRow): Promise<void> {
    await this.executor.insert(productMedia).values({
      id: row.id,
      productId: row.productId,
      assetId: row.assetId,
      role: row.role,
      sortOrder: row.sortOrder,
      idempotencyKey: row.idempotencyKey,
      createdAt: row.createdAt,
    });
  }

  async markAssetReady(assetId: string, metadata?: Record<string, unknown>): Promise<void> {
    await this.executor.update(assets).set({
      status: 'ready',
      ...(metadata !== undefined ? { metadata } : {}),
    }).where(eq(assets.id, assetId));
  }

  async setMediaRole(mediaId: string, role: ProductMediaRole): Promise<void> {
    await this.executor.update(productMedia).set({ role }).where(eq(productMedia.id, mediaId));
  }

  async removeMediaAndMarkAssetDeleted(mediaId: string, assetId: string): Promise<void> {
    try {
      // The caller holds the media row lock. Membership and historical pins
      // include references that have no foreign key to the original upload.
      const reference = await this.executor.execute<{ in_use: boolean }>(sql`
        select exists (
          select 1 from design_campaigns
          where product_id = (select product_id from product_media where id = ${mediaId})
            and reference_ids @> jsonb_build_array(${mediaId}::text)
        ) or exists (
          select 1 from design_pinned_references where media_id = ${mediaId}
        ) as in_use
      `);
      if (reference.rows[0]?.in_use) {
        throw new ProductMediaError('MEDIA_IN_USE', 'Media is referenced by a campaign or its history and cannot be deleted.');
      }
      await this.executor.delete(productMedia).where(eq(productMedia.id, mediaId));
      await this.executor.update(assets).set({ status: 'deleted' }).where(eq(assets.id, assetId));
    } catch (error) {
      const refErr = isPinnedMediaReferenceError(error);
      if (refErr.matched) {
        throw new ProductMediaError(
          'MEDIA_IN_USE',
          'Media is referenced by a campaign or its history and cannot be deleted.',
          refErr.constraint ? { constraint: refErr.constraint } : {},
        );
      }
      throw error;
    }
  }

  async lockNextOrphanedAsset(criteria: OrphanCriteria): Promise<OrphanedAssetRecord | undefined> {
    const [row] = await this.executor.select({ id: assets.id, storageKey: assets.storageKey, status: assets.status, metadata: assets.metadata })
      .from(assets)
      .where(and(
        eq(assets.assetType, 'image'),
        eq(assets.storageProvider, 'other'),
        sql`${assets.metadata}->>'provider' = ${criteria.provider}`,
        or(
          eq(assets.status, 'deleted'),
          eq(assets.status, 'failed'),
          and(eq(assets.status, 'pending'), lt(assets.createdAt, criteria.pendingBefore)),
        ),
        sql`coalesce((${assets.metadata}->'purge'->>'attempts')::int, 0) < ${criteria.maxAttempts}`,
        sql`not exists (select 1 from ${productMedia} where ${productMedia.assetId} = ${assets.id})`,
        sql`not exists (select 1 from design_pinned_references dpr where dpr.asset_id = ${assets.id})`,
        sql`not exists (select 1 from design_asset_versions dav where dav.artifact_asset_id = ${assets.id} or dav.thumbnail_asset_id = ${assets.id})`,
        criteria.excludeAssetIds.length > 0 ? notInArray(assets.id, [...criteria.excludeAssetIds]) : undefined,
      ))
      .orderBy(asc(assets.createdAt), asc(assets.id))
      .limit(1)
      .for('update', { skipLocked: true });
    if (!row || (row.status !== 'pending' && row.status !== 'failed' && row.status !== 'deleted')) return undefined;
    const purge = row.metadata?.purge as { attempts?: unknown } | undefined;
    const attempts = typeof purge?.attempts === 'number' ? purge.attempts : 0;
    return { assetId: row.id, storageKey: row.storageKey, status: row.status, purgeAttempts: attempts };
  }

  async deleteOrphanedAsset(assetId: string): Promise<void> {
    await this.executor.delete(assets).where(and(eq(assets.id, assetId), unreferencedNonReady(assetId)));
  }

  async recordPurgeFailure(assetId: string, failure: PurgeFailure): Promise<void> {
    const purge = JSON.stringify({ attempts: failure.attempts, lastAttemptAt: failure.lastAttemptAt.toISOString() });
    await this.executor.update(assets).set({
      metadata: sql`jsonb_set(coalesce(${assets.metadata}, '{}'::jsonb), '{purge}', ${purge}::jsonb, true)`,
    }).where(eq(assets.id, assetId));
  }
}

/** Guard shared by every asset-row removal: never a `ready` asset, never one still referenced by product media or Design Generation. */
function unreferencedNonReady(assetId: string) {
  return and(
    or(eq(assets.status, 'pending'), eq(assets.status, 'failed'), eq(assets.status, 'deleted')),
    sql`not exists (select 1 from ${productMedia} where ${productMedia.assetId} = ${assetId})`,
    sql`not exists (select 1 from design_pinned_references dpr where dpr.asset_id = ${assetId})`,
    sql`not exists (select 1 from design_asset_versions dav where dav.artifact_asset_id = ${assetId} or dav.thumbnail_asset_id = ${assetId})`,
  );
}

const pmSoftDeleteColCache = new WeakMap<RecutDatabase, Promise<boolean>>();
function hasCampaignSoftDelete(database: RecutDatabase): Promise<boolean> {
  let cached = pmSoftDeleteColCache.get(database);
  if (!cached) {
    cached = database.execute<{ exists: boolean }>(sql`
      select exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'design_campaigns' and column_name = 'deleted_at'
      ) as exists
    `).then(r => Boolean(r.rows[0]?.exists)).catch(() => false);
    pmSoftDeleteColCache.set(database, cached);
  }
  return cached;
}

/** PostgreSQL adapter for the product media port. Ownership is enforced through the project join. */
export class PostgresProductMediaStore implements ProductMediaStore {
  constructor(private readonly database: RecutDatabase) {}

  async findOwnedProduct(ownerUserId: string, projectId: string): Promise<ProductRecord | undefined> {
    const checkSoftDelete = await hasCampaignSoftDelete(this.database);
    const [row] = await this.database.select({ product: products }).from(products)
      .innerJoin(projects, eq(projects.id, products.projectId))
      .where(and(
        eq(projects.id, projectId),
        eq(projects.ownerUserId, ownerUserId),
        checkSoftDelete
          ? sql`not exists (select 1 from design_campaigns dc where dc.project_id = ${projects.id} and dc.deleted_at is not null)`
          : undefined,
      )).limit(1);
    return row ? toProduct(row.product) : undefined;
  }

  async hasOwnedProject(ownerUserId: string, projectId: string): Promise<boolean> {
    const [row] = await this.database.select({ id: projects.id }).from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.ownerUserId, ownerUserId))).limit(1);
    return row !== undefined;
  }

  async findOwnedMedia(ownerUserId: string, mediaId: string): Promise<MediaRecord | undefined> {
    const [row] = await selectMediaRows(this.database)
      .innerJoin(products, eq(products.id, productMedia.productId))
      .innerJoin(projects, eq(projects.id, products.projectId))
      .where(and(eq(productMedia.id, mediaId), eq(projects.ownerUserId, ownerUserId))).limit(1);
    return row ? toMedia(row) : undefined;
  }

  async findOwnedMediaByAsset(ownerUserId: string, assetId: string): Promise<MediaRecord | undefined> {
    const [row] = await selectMediaRows(this.database)
      .innerJoin(products, eq(products.id, productMedia.productId))
      .innerJoin(projects, eq(projects.id, products.projectId))
      .where(and(eq(productMedia.assetId, assetId), eq(assets.assetType, 'image'), eq(projects.ownerUserId, ownerUserId)))
      .limit(1);
    return row ? toMedia(row) : undefined;
  }

  async listMedia(productId: string): Promise<MediaRecord[]> {
    const rows = await selectMediaRows(this.database).where(eq(productMedia.productId, productId))
      .orderBy(asc(productMedia.sortOrder), asc(productMedia.createdAt));
    return rows.map(toMedia);
  }

  async findMediaByIdempotencyKey(productId: string, idempotencyKey: string): Promise<MediaRecord | undefined> {
    return new SqlProductMediaOperations(this.database).findMediaByIdempotencyKey(productId, idempotencyKey);
  }

  async insertPendingAsset(asset: PendingAssetRecord): Promise<void> {
    const metadata: Record<string, unknown> = asset.provider === 'cloudinary'
      ? { provider: 'cloudinary', publicId: asset.storageKey }
      : { provider: asset.provider, checksumSha256: asset.sha256 };
    await this.database.insert(assets).values({
      id: asset.id,
      projectId: asset.projectId,
      uploadedBy: asset.ownerUserId,
      assetType: 'image',
      storageProvider: 'other',
      storageKey: asset.storageKey,
      originalFilename: asset.originalFilename,
      mimeType: asset.mediaType,
      sizeBytes: BigInt(asset.sizeBytes),
      width: asset.width,
      height: asset.height,
      checksum: asset.sha256,
      status: 'pending',
      metadata,
      createdAt: asset.createdAt,
    });
  }

  async markAssetFailed(assetId: string): Promise<boolean> {
    const updated = await this.database.update(assets).set({ status: 'failed' })
      .where(and(eq(assets.id, assetId), eq(assets.status, 'pending'))).returning({ id: assets.id });
    return updated.length > 0;
  }

  async deleteUnreferencedAsset(assetId: string): Promise<void> {
    await this.database.delete(assets).where(and(eq(assets.id, assetId), unreferencedNonReady(assetId)));
  }

  async transaction<T>(work: (tx: ProductMediaTransaction) => Promise<T>): Promise<T> {
    return this.database.transaction(async (trx) => work(new SqlProductMediaOperations(trx)));
  }
}
