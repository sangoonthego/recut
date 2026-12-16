import { and, eq, sql } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { assets, projects } from '../../../../../shared/database/schema';
import type {
  DesignArtifactMetadata,
  DesignArtifactRepository,
  NewDesignArtifactRecord,
  PersistedDesignArtifact,
} from '../../../application/ports/artifact-repository';
import { DesignMediaError } from '../../../domain/errors';
import { assertSha256Hex } from '../../../domain/media';
import { parseDesignStorageKey } from '../storage/safe-path';

type Transaction = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
type Executor = RecutDatabase | Transaction;

const DESIGN_NAMESPACE = 'design-generation' as const;

export const DESIGN_STORAGE_PROVIDER = 'local' as const;

export function buildDesignAssetInsertRow(input: NewDesignArtifactRecord) {
  parseDesignStorageKey(input.storageKey);
  const checksum = assertSha256Hex(input.sha256);
  if (!Number.isSafeInteger(input.sizeBytes) || input.sizeBytes < 1) {
    throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Asset sizeBytes must be a positive integer.');
  }
  if (input.metadata.namespace !== DESIGN_NAMESPACE) {
    throw new DesignMediaError('DESIGN_STORAGE_CONFIG_INVALID', 'Asset metadata namespace must be design-generation.');
  }

  return {
    id: input.id,
    projectId: input.projectId,
    uploadedBy: input.uploadedBy ?? null,
    assetType: input.metadata.kind === 'receipt' ? ('json' as const) : ('image' as const),
    storageProvider: DESIGN_STORAGE_PROVIDER,
    storageKey: input.storageKey,
    originalFilename: null,
    mimeType: input.mime,
    sizeBytes: BigInt(input.sizeBytes),
    width: input.width ?? null,
    height: input.height ?? null,
    durationMs: null,
    checksum,
    status: 'ready' as const,
    metadata: { ...input.metadata, namespace: DESIGN_NAMESPACE } as Record<string, unknown>,
    createdAt: input.createdAt,
  };
}

function toPersistedArtifact(row: {
  id: string;
  projectId: string;
  storageProvider: string | null;
  storageKey: string;
  mimeType: string;
  sizeBytes: bigint;
  width: number | null;
  height: number | null;
  checksum: string | null;
  status: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}): PersistedDesignArtifact | undefined {
  if (row.storageProvider !== DESIGN_STORAGE_PROVIDER) return undefined;
  if (row.status !== 'ready' && row.status !== 'deleted') return undefined;
  if (!row.metadata || row.metadata.namespace !== DESIGN_NAMESPACE) return undefined;
  return {
    id: row.id,
    projectId: row.projectId,
    storageProvider: DESIGN_STORAGE_PROVIDER,
    storageKey: row.storageKey,
    mime: row.mimeType,
    sizeBytes: Number(row.sizeBytes),
    width: row.width,
    height: row.height,
    sha256: row.checksum,
    status: row.status,
    metadata: row.metadata as unknown as DesignArtifactMetadata,
    createdAt: row.createdAt,
  };
}

/**
 * Narrow Drizzle persistence adapter over the existing `assets` table (zero migrations).
 * Persists with `storageProvider = 'local'` and `metadata.namespace = 'design-generation'`
 * so ProductMediaService's orphan sweeper (`storage_provider = 'other'`) never touches these rows.
 */
export class PostgresDesignArtifactRepository implements DesignArtifactRepository {
  constructor(private readonly executor: Executor) {}

  async recordReadyArtifact(input: NewDesignArtifactRecord): Promise<PersistedDesignArtifact> {
    const values = buildDesignAssetInsertRow(input);
    await this.executor.insert(assets).values(values);
    return {
      id: values.id,
      projectId: values.projectId,
      storageProvider: DESIGN_STORAGE_PROVIDER,
      storageKey: values.storageKey,
      mime: values.mimeType,
      sizeBytes: Number(values.sizeBytes),
      width: values.width,
      height: values.height,
      sha256: values.checksum,
      status: 'ready',
      metadata: { ...input.metadata, namespace: DESIGN_NAMESPACE },
      createdAt: values.createdAt,
    };
  }

  async findOwnedArtifact(
    artifactId: string,
    ownerUserId: string,
  ): Promise<PersistedDesignArtifact | undefined> {
    const [row] = await this.executor
      .select({
        id: assets.id,
        projectId: assets.projectId,
        storageProvider: assets.storageProvider,
        storageKey: assets.storageKey,
        mimeType: assets.mimeType,
        sizeBytes: assets.sizeBytes,
        width: assets.width,
        height: assets.height,
        checksum: assets.checksum,
        status: assets.status,
        metadata: assets.metadata,
        createdAt: assets.createdAt,
      })
      .from(assets)
      .innerJoin(projects, eq(projects.id, assets.projectId))
      .where(
        and(
          eq(assets.id, artifactId),
          eq(projects.ownerUserId, ownerUserId),
          eq(assets.storageProvider, DESIGN_STORAGE_PROVIDER),
          sql`${assets.metadata}->>'namespace' = ${DESIGN_NAMESPACE}`,
        ),
      )
      .limit(1);

    return row ? toPersistedArtifact(row) : undefined;
  }

  async markArtifactDeleted(artifactId: string, ownerUserId: string): Promise<boolean> {
    const existing = await this.findOwnedArtifact(artifactId, ownerUserId);
    if (!existing) return false;
    await this.executor
      .update(assets)
      .set({ status: 'deleted' })
      .where(
        and(
          eq(assets.id, artifactId),
          eq(assets.storageProvider, DESIGN_STORAGE_PROVIDER),
          sql`${assets.metadata}->>'namespace' = ${DESIGN_NAMESPACE}`,
        ),
      );
    return true;
  }
}

