import { randomUUID } from 'node:crypto';
import type { DesignMediaPort, SupportedReferenceMime } from '../ports/media';
import type { DesignGenerationStore } from '../ports/store';

export interface DesignAssetLifecycleLogger {
  warn(event: string, details: Record<string, unknown>): void;
  info?(event: string, details: Record<string, unknown>): void;
}

const defaultLogger: DesignAssetLifecycleLogger = {
  warn(event, details) {
    process.stderr.write(`${JSON.stringify({ level: 'warn', event, ...details })}\n`);
  },
};

export interface DurableDesignAssetIntent {
  readonly assetId: string;
  readonly storageKey: string;
  readonly provider: string;
  readonly durable: boolean;
}

export type PendingAssetReconcileOutcome =
  | 'cleaned'
  | 'preserved_committed'
  | 'cleanup_failed_retained_for_sweep'
  | 'deferred_db_unavailable'
  | 'already_handled';

/**
 * Persists a durable `pending` row in `assets` with a stable storage key BEFORE uploading bytes
 * to external storage (e.g., Cloudinary). Survives process crashes so the bounded orphan sweeper
 * can recover abandoned uploads.
 */
export async function createPendingDesignAssetIntent(params: {
  readonly store: DesignGenerationStore;
  readonly media: DesignMediaPort;
  readonly projectId: string;
  readonly uploadedBy: string;
  readonly blobKind: 'DERIVATIVE' | 'IMAGE' | 'THUMBNAIL';
  readonly assetKind: 'design-derivative' | 'design-artifact';
  readonly mimeType: SupportedReferenceMime;
  readonly sizeBytes: number;
  readonly width: number;
  readonly height: number;
  readonly sha256: string;
  readonly operationId?: string;
  readonly createdAt: Date;
}): Promise<DurableDesignAssetIntent> {
  const assetId = randomUUID();
  const provider = params.media.getBlobProvider?.() ?? 'memory';
  const storageKey =
    params.media.buildPrivateStorageKey?.(params.projectId, params.blobKind, assetId)
    ?? `recut/design/${params.projectId}/design/${params.blobKind.toLowerCase()}/${assetId}`;

  if (params.store.insertPendingDesignAsset) {
    await params.store.insertPendingDesignAsset({
      assetId,
      projectId: params.projectId,
      uploadedBy: params.uploadedBy,
      storageKey,
      mimeType: params.mimeType,
      sizeBytes: params.sizeBytes,
      width: params.width,
      height: params.height,
      sha256: params.sha256,
      kind: params.assetKind,
      provider,
      operationId: params.operationId,
      createdAt: params.createdAt,
    });
    return { assetId, storageKey, provider, durable: true };
  }

  return { assetId, storageKey, provider, durable: false };
}

/**
 * Safe compensation for a pending Design Generation asset after an upload error, publish failure,
 * cancellation, or fencing event.
 *
 * Guarantees:
 * - Atomically marks `status = 'pending' -> 'failed'` before attempting provider deletion,
 *   preventing check-then-delete races with concurrent publication.
 * - Never deletes a blob whose `assets` row already committed as `ready` (ambiguous commit safety).
 * - Never deletes a blob when the database is unavailable during reconciliation (fail closed, retain for sweeper).
 * - Never silently swallows cleanup failures: logs secret-free structured warnings and retains
 *   the durable `failed` row for bounded orphan sweeping.
 */
export async function reconcileAndCleanupPendingAsset(params: {
  readonly store: DesignGenerationStore;
  readonly media: DesignMediaPort;
  readonly intent: DurableDesignAssetIntent;
  readonly reason: string;
  readonly logger?: DesignAssetLifecycleLogger;
}): Promise<PendingAssetReconcileOutcome> {
  const logger = params.logger ?? defaultLogger;
  const { assetId, storageKey, provider, durable } = params.intent;

  let rowStillPresent = durable;
  if (durable && params.store.markPendingDesignAssetFailed) {
    let markedFailed: boolean;
    try {
      markedFailed = await params.store.markPendingDesignAssetFailed(assetId);
    } catch {
      logger.warn('design_asset_reconciliation_deferred', {
        assetId,
        storageKey,
        provider,
        reason: params.reason,
        retryPending: true,
      });
      return 'deferred_db_unavailable';
    }

    if (!markedFailed) {
      let currentStatus: string | undefined;
      try {
        currentStatus = await params.store.findAssetStatusById?.(assetId);
      } catch {
        logger.warn('design_asset_reconciliation_deferred', {
          assetId,
          storageKey,
          provider,
          reason: params.reason,
          retryPending: true,
        });
        return 'deferred_db_unavailable';
      }
      if (currentStatus === 'ready') {
        logger.warn('design_asset_preserved_committed', {
          assetId,
          storageKey,
          provider,
          reason: params.reason,
        });
        return 'preserved_committed';
      }
      if (currentStatus !== 'failed' && currentStatus !== undefined) {
        return 'already_handled';
      }
      // If an aged `pending` intent was already purged by the sweeper (`currentStatus === undefined`)
      // or marked `failed` before a delayed upload landed, fall through to idempotently delete any
      // late-arriving blob at this unique `storageKey` so it cannot remain an untracked orphan.
      rowStillPresent = currentStatus !== undefined;
    }
  }

  try {
    await params.media.deletePrivateBlobIfUnpinned(storageKey);
  } catch {
    logger.warn('design_asset_cleanup_failed', {
      assetId,
      storageKey,
      provider,
      reason: params.reason,
      retryPending: rowStillPresent,
    });
    return 'cleanup_failed_retained_for_sweep';
  }

  if (rowStillPresent && params.store.deleteUnreferencedDesignAsset) {
    try {
      await params.store.deleteUnreferencedDesignAsset(assetId);
    } catch {
      logger.warn('design_asset_row_cleanup_failed', {
        assetId,
        storageKey,
        provider,
        reason: params.reason,
        retryPending: true,
      });
    }
  }
  return 'cleaned';
}
