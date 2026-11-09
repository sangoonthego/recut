import { randomUUID } from 'node:crypto';
import type {
  MediaAssetStatus, MediaRecord, NewMediaRow, OrphanCriteria, OrphanedAssetRecord, PendingAssetRecord, ProductMediaStore,
  ProductMediaTransaction, ProductRecord, PurgeFailure,
} from '../../server/src/modules/product-media/application/ports/product-media-store';
import type { MediaType, ProductMediaRole } from '../../server/src/modules/product-media/domain/model';

export interface FakeAsset {
  id: string;
  projectId: string;
  storageKey: string;
  provider: string;
  assetType: string;
  mediaType: MediaType;
  sizeBytes: number;
  sha256: string;
  width: number;
  height: number;
  originalFilename: string | null;
  status: MediaAssetStatus;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

interface FakeMediaRow {
  id: string;
  productId: string;
  assetId: string;
  role: ProductMediaRole;
  sortOrder: number;
  idempotencyKey: string;
  createdAt: Date;
}

/** Status-aware in-process double of the port, mirroring the PostgreSQL adapter's observable rules. */
export class StatusMemoryStore implements ProductMediaStore {
  readonly owners = new Map<string, string>();
  readonly products = new Map<string, ProductRecord>();
  readonly mediaRows = new Map<string, FakeMediaRow>();
  readonly assets = new Map<string, FakeAsset>();
  /** Number of upcoming transactions that reject before running their work. */
  failTransactions = 0;
  private queue: Promise<unknown> = Promise.resolve();

  seed(owner: string): { projectId: string; productId: string } {
    const projectId = randomUUID();
    const productId = randomUUID();
    this.owners.set(projectId, owner);
    this.products.set(productId, { id: productId, projectId, price: undefined, updatedAt: new Date('2026-11-08T00:00:00.000Z') });
    return { projectId, productId };
  }

  /** Inserts an asset row directly, for sweeper fixtures. */
  addAsset(input: Partial<FakeAsset> & { status: MediaAssetStatus; createdAt: Date }): FakeAsset {
    const id = input.id ?? randomUUID();
    const asset: FakeAsset = {
      id,
      projectId: input.projectId ?? randomUUID(),
      storageKey: input.storageKey ?? `recut/dev/${randomUUID()}/${id}`,
      provider: input.provider ?? 'memory',
      assetType: input.assetType ?? 'image',
      mediaType: input.mediaType ?? 'image/png',
      sizeBytes: input.sizeBytes ?? 1,
      sha256: input.sha256 ?? 'a'.repeat(64),
      width: input.width ?? 1,
      height: input.height ?? 1,
      originalFilename: input.originalFilename ?? null,
      status: input.status,
      metadata: input.metadata ?? { provider: input.provider ?? 'memory' },
      createdAt: input.createdAt,
    };
    this.assets.set(id, asset);
    return asset;
  }

  assetByKey(storageKey: string): FakeAsset | undefined {
    return [...this.assets.values()].find(asset => asset.storageKey === storageKey);
  }

  private record(row: FakeMediaRow): MediaRecord {
    const asset = this.assets.get(row.assetId);
    if (!asset) throw new Error('Missing asset for media row.');
    return {
      id: row.id, projectId: asset.projectId, productId: row.productId, assetId: row.assetId, role: row.role,
      sortOrder: row.sortOrder, idempotencyKey: row.idempotencyKey, mediaType: asset.mediaType, sizeBytes: asset.sizeBytes,
      sha256: asset.sha256, width: asset.width, height: asset.height, originalFilename: asset.originalFilename,
      assetStatus: asset.status, storageKey: asset.storageKey, createdAt: row.createdAt,
    };
  }

  async findOwnedProduct(owner: string, projectId: string): Promise<ProductRecord | undefined> {
    if (this.owners.get(projectId) !== owner) return undefined;
    return [...this.products.values()].find(product => product.projectId === projectId);
  }

  async hasOwnedProject(owner: string, projectId: string): Promise<boolean> {
    return this.owners.get(projectId) === owner;
  }

  async findOwnedMedia(owner: string, mediaId: string): Promise<MediaRecord | undefined> {
    const row = this.mediaRows.get(mediaId);
    if (!row) return undefined;
    const record = this.record(row);
    return this.owners.get(record.projectId) === owner ? record : undefined;
  }

  async findOwnedMediaByAsset(owner: string, assetId: string): Promise<MediaRecord | undefined> {
    const row = [...this.mediaRows.values()].find(item => item.assetId === assetId);
    if (!row || this.assets.get(row.assetId)?.assetType !== 'image') return undefined;
    const record = this.record(row);
    return this.owners.get(record.projectId) === owner ? record : undefined;
  }

  async listMedia(productId: string): Promise<MediaRecord[]> {
    return [...this.mediaRows.values()].filter(row => row.productId === productId).map(row => this.record(row))
      .sort((left, right) => left.sortOrder - right.sortOrder || left.createdAt.getTime() - right.createdAt.getTime());
  }

  async findMediaByIdempotencyKey(productId: string, idempotencyKey: string): Promise<MediaRecord | undefined> {
    const row = [...this.mediaRows.values()].find(item => item.productId === productId && item.idempotencyKey === idempotencyKey);
    return row ? this.record(row) : undefined;
  }

  async insertPendingAsset(asset: PendingAssetRecord): Promise<void> {
    this.assets.set(asset.id, {
      id: asset.id, projectId: asset.projectId, storageKey: asset.storageKey, provider: asset.provider, assetType: 'image',
      mediaType: asset.mediaType, sizeBytes: asset.sizeBytes, sha256: asset.sha256, width: asset.width, height: asset.height,
      originalFilename: asset.originalFilename, status: 'pending', metadata: { provider: asset.provider }, createdAt: asset.createdAt,
    });
  }

  async markAssetFailed(assetId: string): Promise<boolean> {
    const asset = this.assets.get(assetId);
    if (!asset || asset.status !== 'pending') return false;
    asset.status = 'failed';
    return true;
  }

  async deleteUnreferencedAsset(assetId: string): Promise<void> {
    const asset = this.assets.get(assetId);
    if (!asset || asset.status === 'ready') return;
    if ([...this.mediaRows.values()].some(row => row.assetId === assetId)) return;
    this.assets.delete(assetId);
  }

  transaction<T>(work: (tx: ProductMediaTransaction) => Promise<T>): Promise<T> {
    if (this.failTransactions > 0) {
      this.failTransactions -= 1;
      return Promise.reject(new Error('simulated transaction failure'));
    }
    const run = this.queue.then(() => work(this.asTransaction()));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private asTransaction(): ProductMediaTransaction {
    return {
      lockProduct: async (productId) => this.products.get(productId),
      setProductPrice: async (productId, price, updatedAt) => {
        const product = this.products.get(productId);
        if (product) this.products.set(productId, { ...product, price, updatedAt });
      },
      findMediaByIdempotencyKey: (productId, key) => this.findMediaByIdempotencyKey(productId, key),
      countMedia: async (productId) => [...this.mediaRows.values()].filter(row => row.productId === productId).length,
      findHeroMediaId: async (productId) =>
        [...this.mediaRows.values()].find(row => row.productId === productId && row.role === 'hero')?.id,
      lockMedia: async (mediaId) => {
        const row = this.mediaRows.get(mediaId);
        return row ? this.record(row) : undefined;
      },
      insertMedia: async (row: NewMediaRow) => {
        if (!this.assets.has(row.assetId)) throw new Error('Missing asset for media row.');
        this.mediaRows.set(row.id, { ...row });
      },
      markAssetReady: async (assetId, metadata) => {
        const asset = this.assets.get(assetId);
        if (!asset) return;
        asset.status = 'ready';
        if (metadata) asset.metadata = { ...metadata };
      },
      setMediaRole: async (mediaId, role) => {
        const row = this.mediaRows.get(mediaId);
        if (row) row.role = role;
      },
      removeMediaAndMarkAssetDeleted: async (mediaId, assetId) => {
        this.mediaRows.delete(mediaId);
        const asset = this.assets.get(assetId);
        if (asset) asset.status = 'deleted';
      },
      lockNextOrphanedAsset: async (criteria) => this.nextOrphan(criteria),
      deleteOrphanedAsset: async (assetId) => { this.assets.delete(assetId); },
      recordPurgeFailure: async (assetId, purge: PurgeFailure) => {
        const asset = this.assets.get(assetId);
        if (asset) asset.metadata = { ...asset.metadata, purge: { attempts: purge.attempts, lastAttemptAt: purge.lastAttemptAt.toISOString() } };
      },
    };
  }

  private nextOrphan(criteria: OrphanCriteria): OrphanedAssetRecord | undefined {
    const referenced = new Set([...this.mediaRows.values()].map(row => row.assetId));
    const candidates = [...this.assets.values()].filter((asset) => {
      if (asset.assetType !== 'image' || asset.metadata.provider !== criteria.provider) return false;
      if (referenced.has(asset.id) || criteria.excludeAssetIds.includes(asset.id)) return false;
      if (purgeAttempts(asset) >= criteria.maxAttempts) return false;
      return asset.status === 'deleted' || asset.status === 'failed'
        || (asset.status === 'pending' && asset.createdAt.getTime() < criteria.pendingBefore.getTime());
    }).sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime() || left.id.localeCompare(right.id));
    const asset = candidates[0];
    if (!asset) return undefined;
    return { assetId: asset.id, storageKey: asset.storageKey, status: asset.status as OrphanedAssetRecord['status'],
      purgeAttempts: purgeAttempts(asset) };
  }
}

export function purgeAttempts(asset: FakeAsset): number {
  const purge = asset.metadata.purge as { attempts?: number } | undefined;
  return typeof purge?.attempts === 'number' ? purge.attempts : 0;
}
