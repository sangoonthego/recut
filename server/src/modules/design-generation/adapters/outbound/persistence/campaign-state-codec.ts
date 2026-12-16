import type { AssetExecutionPhase, SlotExecutionRecord } from '../../../domain/campaign/asset-state';
import { DesignCampaignError } from '../../../domain/campaign/campaign-errors';
import {
  DESIGN_CAMPAIGN_STATE_SCHEMA_VERSION,
  type CampaignOutcome,
  type GenerationSnapshot,
  type PersistedCampaignJobState,
  type PersistedJobDbStage,
  type PersistedJobDbStatus,
} from '../../../domain/campaign/campaign-state';

const MAX_PERSISTED_JSONB_BYTES = 512 * 1024;

const FORBIDDEN_SECRET_KEYS: ReadonlySet<string> = new Set([
  'token',
  'workertoken',
  'authorization',
  'authheader',
  'workerurl',
  'workerhost',
  'secret',
  'apikey',
  'password',
]);

const VALID_DB_STATUSES: ReadonlySet<string> = new Set<PersistedJobDbStatus>([
  'QUEUED',
  'RUNNING',
  'SUCCEEDED',
  'FAILED_RETRYABLE',
  'FAILED_FINAL',
  'CANCELLED',
]);

const VALID_DB_STAGES: ReadonlySet<string> = new Set<PersistedJobDbStage>([
  'ANALYZING',
  'PLANNING',
  'GENERATING',
  'VALIDATING',
  'RENDERING',
]);

const VALID_OUTCOMES: ReadonlySet<string> = new Set<CampaignOutcome>([
  'QUEUED',
  'RUNNING',
  'CANCEL_PENDING',
  'COMPLETED',
  'PARTIAL',
  'FAILED',
  'SUSPENDED_UNKNOWN',
  'CANCELLED',
]);

const VALID_PHASES: ReadonlySet<string> = new Set<AssetExecutionPhase>([
  'PENDING',
  'ATTEMPT_ALLOCATED',
  'STAGING',
  'REQUEST_PERSISTED',
  'SUBMITTING',
  'ACCEPTED',
  'RUNNING',
  'REMOTE_SUCCEEDED',
  'ARTIFACT_STORED',
  'ARTIFACT_RECORDED',
  'COMPLETED',
  'FAILED',
  'OUTCOME_UNKNOWN',
  'CANCELLED',
]);

export interface EncodedCampaignJobColumns {
  readonly payload: Record<string, unknown>;
  readonly result: Record<string, unknown>;
}

function assertSafePersistedValue(value: unknown, depth = 0): void {
  if (depth > 20) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', 'Persisted campaign JSON nesting exceeded safe depth.');
  }
  if (value === null || value === undefined || typeof value === 'boolean' || typeof value === 'number') {
    return;
  }
  if (typeof value === 'string') {
    if (
      /Bearer\s+[A-Za-z0-9._~+/=-]{8,}/i.test(value)
      || value.includes('RECUT_DESIGN_WORKER_TOKEN')
      || /data:image\/[a-z0-9.+-]+;base64,/i.test(value)
      || /https?:\/\/[^/\s]+\/worker\/v1\b/i.test(value)
    ) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_STATE_CORRUPT',
        'Forbidden secret, private Worker URL, or inline image payload detected in persisted campaign state.',
      );
    }
    return;
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_STATE_CORRUPT',
      'Binary image bytes must never be stored in jobs JSONB columns.',
    );
  }
  if (Array.isArray(value)) {
    for (const item of value) assertSafePersistedValue(item, depth + 1);
    return;
  }
  if (typeof value === 'object') {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_SECRET_KEYS.has(key.toLowerCase())) {
        throw new DesignCampaignError(
          'DESIGN_CAMPAIGN_STATE_CORRUPT',
          `Forbidden credential or private endpoint field (${key}) in persisted campaign state.`,
        );
      }
      assertSafePersistedValue(entry, depth + 1);
    }
  }
}

function assertBoundedJson(label: string, obj: Record<string, unknown>): void {
  const bytes = Buffer.byteLength(JSON.stringify(obj), 'utf8');
  if (bytes > MAX_PERSISTED_JSONB_BYTES) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_STATE_CORRUPT',
      `Persisted campaign ${label} JSONB exceeded ${MAX_PERSISTED_JSONB_BYTES} bytes.`,
    );
  }
}

export function encodeCampaignJobColumns(state: PersistedCampaignJobState): EncodedCampaignJobColumns {
  if (state.schemaVersion !== DESIGN_CAMPAIGN_STATE_SCHEMA_VERSION) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', 'Unsupported campaign state schemaVersion.');
  }
  if (!VALID_DB_STATUSES.has(state.dbStatus) || !VALID_DB_STAGES.has(state.dbStage) || !VALID_OUTCOMES.has(state.outcome)) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_INVALID', 'Invalid campaign status, stage, or outcome.');
  }

  const payload: Record<string, unknown> = {
    schemaVersion: state.schemaVersion,
    jobId: state.jobId,
    projectId: state.projectId,
    ownerUserId: state.ownerUserId,
    campaignId: state.campaignId,
    generationId: state.generationId,
    idempotencyKey: state.idempotencyKey,
    inputDigest: state.inputDigest,
    snapshot: state.snapshot,
    createdAt: state.createdAt,
  };

  const result: Record<string, unknown> = {
    schemaVersion: state.schemaVersion,
    stateVersion: state.stateVersion,
    outcome: state.outcome,
    cancelRequested: state.cancelRequested,
    ...(state.cancelRequestedAt !== undefined ? { cancelRequestedAt: state.cancelRequestedAt } : {}),
    ...(state.workerEpoch !== undefined ? { workerEpoch: state.workerEpoch } : {}),
    slots: state.slots,
    updatedAt: state.updatedAt,
    ...(state.startedAt !== undefined ? { startedAt: state.startedAt } : {}),
    ...(state.completedAt !== undefined ? { completedAt: state.completedAt } : {}),
    ...(state.errorCode !== undefined ? { errorCode: state.errorCode } : {}),
    ...(state.errorMessage !== undefined ? { errorMessage: state.errorMessage } : {}),
  };

  assertSafePersistedValue(payload);
  assertSafePersistedValue(result);
  assertBoundedJson('payload', payload);
  assertBoundedJson('result', result);
  return { payload, result };
}

export function decodeCampaignJobRow(row: {
  readonly id: string;
  readonly projectId: string;
  readonly status: string;
  readonly stage: string | null;
  readonly idempotencyKey: string;
  readonly payload: Record<string, unknown> | null;
  readonly result: Record<string, unknown> | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly startedAt: Date | null;
  readonly completedAt: Date | null;
}): PersistedCampaignJobState {
  if (!row.payload || !row.result) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', `Job ${row.id} is missing payload or result JSONB.`);
  }
  assertSafePersistedValue(row.payload);
  assertSafePersistedValue(row.result);

  const schemaVersion = row.payload.schemaVersion;
  const resultSchema = row.result.schemaVersion;
  const stateVersion = row.result.stateVersion;
  const outcome = row.result.outcome;
  const slots = row.result.slots;
  const snapshot = row.payload.snapshot;

  if (
    schemaVersion !== DESIGN_CAMPAIGN_STATE_SCHEMA_VERSION
    || resultSchema !== DESIGN_CAMPAIGN_STATE_SCHEMA_VERSION
    || typeof stateVersion !== 'number'
    || !Number.isSafeInteger(stateVersion)
    || stateVersion < 1
    || !VALID_DB_STATUSES.has(row.status)
    || !row.stage
    || !VALID_DB_STAGES.has(row.stage)
    || typeof outcome !== 'string'
    || !VALID_OUTCOMES.has(outcome)
    || !Array.isArray(slots)
    || typeof snapshot !== 'object'
    || snapshot === null
    || typeof row.payload.ownerUserId !== 'string'
    || typeof row.payload.campaignId !== 'string'
    || typeof row.payload.generationId !== 'string'
    || typeof row.payload.inputDigest !== 'string'
  ) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', `Persisted campaign job ${row.id} failed runtime validation.`);
  }

  for (const item of slots) {
    if (
      typeof item !== 'object'
      || item === null
      || typeof (item as Record<string, unknown>).slotId !== 'string'
      || typeof (item as Record<string, unknown>).phase !== 'string'
      || !VALID_PHASES.has((item as Record<string, unknown>).phase as string)
    ) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', `Persisted campaign slot in job ${row.id} is corrupt.`);
    }
  }

  return Object.freeze({
    schemaVersion: DESIGN_CAMPAIGN_STATE_SCHEMA_VERSION,
    stateVersion,
    jobId: row.id,
    projectId: row.projectId,
    ownerUserId: row.payload.ownerUserId,
    campaignId: row.payload.campaignId,
    generationId: row.payload.generationId,
    idempotencyKey: row.idempotencyKey,
    inputDigest: row.payload.inputDigest,
    dbStatus: row.status as PersistedJobDbStatus,
    dbStage: row.stage as PersistedJobDbStage,
    outcome: outcome as CampaignOutcome,
    cancelRequested: Boolean(row.result.cancelRequested),
    ...(typeof row.result.cancelRequestedAt === 'string' ? { cancelRequestedAt: row.result.cancelRequestedAt } : {}),
    ...(typeof row.result.workerEpoch === 'string' ? { workerEpoch: row.result.workerEpoch } : {}),
    snapshot: snapshot as GenerationSnapshot,
    slots: Object.freeze(slots as SlotExecutionRecord[]),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(row.startedAt ? { startedAt: row.startedAt.toISOString() } : {}),
    ...(row.completedAt ? { completedAt: row.completedAt.toISOString() } : {}),
    ...(row.errorCode ? { errorCode: row.errorCode } : {}),
    ...(row.errorMessage ? { errorMessage: row.errorMessage } : {}),
  });
}
