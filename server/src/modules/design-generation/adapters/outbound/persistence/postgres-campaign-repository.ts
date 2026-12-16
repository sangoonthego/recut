import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { jobs, projects } from '../../../../../shared/database/schema';
import type {
  CampaignJobRepository,
  CreateCampaignJobResult,
} from '../../../application/ports/campaign-repository';
import { DesignCampaignError } from '../../../domain/campaign/campaign-errors';
import { hasUnresolvedWorkerAttempt } from '../../../domain/campaign/campaign-progress';
import {
  DESIGN_CAMPAIGN_JOB_TYPE,
  updateCampaignState,
  type PersistedCampaignJobState,
} from '../../../domain/campaign/campaign-state';
import { decodeCampaignJobRow, encodeCampaignJobColumns } from './campaign-state-codec';

type Transaction = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
type Executor = RecutDatabase | Transaction;

const DESIGN_CAMPAIGN_TARGET_TYPE = 'design_campaign' as const;

const JOB_SELECT_COLUMNS = {
  id: jobs.id,
  projectId: jobs.projectId,
  status: jobs.status,
  stage: jobs.stage,
  idempotencyKey: jobs.idempotencyKey,
  payload: jobs.payload,
  result: jobs.result,
  errorCode: jobs.errorCode,
  errorMessage: jobs.errorMessage,
  createdAt: jobs.createdAt,
  updatedAt: jobs.updatedAt,
  startedAt: jobs.startedAt,
  completedAt: jobs.completedAt,
};

export function buildCampaignJobInsertValues(state: PersistedCampaignJobState) {
  const { payload, result } = encodeCampaignJobColumns(state);
  return {
    id: state.jobId,
    projectId: state.projectId,
    jobType: DESIGN_CAMPAIGN_JOB_TYPE,
    targetType: DESIGN_CAMPAIGN_TARGET_TYPE,
    targetId: null,
    status: state.dbStatus,
    stage: state.dbStage,
    idempotencyKey: state.idempotencyKey,
    payload,
    result,
    attempt: 0,
    maxAttempts: 1,
    errorCode: state.errorCode ?? null,
    errorMessage: state.errorMessage ?? null,
    createdAt: new Date(state.createdAt),
    updatedAt: new Date(state.updatedAt),
    startedAt: state.startedAt ? new Date(state.startedAt) : null,
    completedAt: state.completedAt ? new Date(state.completedAt) : null,
  };
}

/**
 * Zero-migration Drizzle CampaignJobRepository over the existing `jobs` and `projects` tables.
 * Enforces owner-scoped reads, unique `(project_id, job_type, idempotency_key)` idempotency,
 * `FOR UPDATE SKIP LOCKED` job claiming, and optimistic CAS via `(result->>'stateVersion')::int`.
 */
export class PostgresCampaignJobRepository implements CampaignJobRepository {
  constructor(private readonly db: RecutDatabase) {}

  async createQueuedJob(state: PersistedCampaignJobState): Promise<CreateCampaignJobResult> {
    const values = buildCampaignJobInsertValues(state);
    const inserted = await this.db
      .insert(jobs)
      .values(values)
      .onConflictDoNothing({ target: [jobs.projectId, jobs.jobType, jobs.idempotencyKey] })
      .returning(JOB_SELECT_COLUMNS);

    if (inserted[0]) {
      return { state: decodeCampaignJobRow(inserted[0]), replayed: false };
    }

    const [existing] = await this.db
      .select(JOB_SELECT_COLUMNS)
      .from(jobs)
      .where(
        and(
          eq(jobs.projectId, state.projectId),
          eq(jobs.jobType, DESIGN_CAMPAIGN_JOB_TYPE),
          eq(jobs.idempotencyKey, state.idempotencyKey),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_PERSISTENCE_CONFLICT',
        'Campaign job insert conflicted but existing row could not be loaded.',
        true,
      );
    }

    const decoded = decodeCampaignJobRow(existing);
    if (decoded.inputDigest !== state.inputDigest) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_IDEMPOTENCY_CONFLICT',
        'Idempotency key already used with different campaign generation inputs.',
      );
    }
    return { state: decoded, replayed: true };
  }

  async findOwnedJob(jobId: string, ownerUserId: string): Promise<PersistedCampaignJobState | undefined> {
    const [row] = await this.db
      .select(JOB_SELECT_COLUMNS)
      .from(jobs)
      .innerJoin(projects, eq(projects.id, jobs.projectId))
      .where(
        and(
          eq(jobs.id, jobId),
          eq(jobs.jobType, DESIGN_CAMPAIGN_JOB_TYPE),
          eq(projects.ownerUserId, ownerUserId),
        ),
      )
      .limit(1);

    return row ? decodeCampaignJobRow(row) : undefined;
  }

  async findJobById(jobId: string): Promise<PersistedCampaignJobState | undefined> {
    const [row] = await this.db
      .select(JOB_SELECT_COLUMNS)
      .from(jobs)
      .where(and(eq(jobs.id, jobId), eq(jobs.jobType, DESIGN_CAMPAIGN_JOB_TYPE)))
      .limit(1);

    return row ? decodeCampaignJobRow(row) : undefined;
  }

  async claimNextQueuedJob(nowIso: string): Promise<PersistedCampaignJobState | undefined> {
    return this.db.transaction(async (tx: Executor) => {
      const [candidate] = await tx
        .select(JOB_SELECT_COLUMNS)
        .from(jobs)
        .where(and(eq(jobs.jobType, DESIGN_CAMPAIGN_JOB_TYPE), eq(jobs.status, 'QUEUED')))
        .orderBy(asc(jobs.createdAt))
        .limit(1)
        .for('update', { skipLocked: true });

      if (!candidate) return undefined;

      const decoded = decodeCampaignJobRow(candidate);
      const claimed = updateCampaignState(
        decoded,
        { dbStatus: 'RUNNING', outcome: 'RUNNING', startedAt: nowIso },
        nowIso,
      );
      const { result } = encodeCampaignJobColumns(claimed);

      const [updated] = await tx
        .update(jobs)
        .set({
          status: claimed.dbStatus,
          attempt: 1,
          result,
          startedAt: new Date(nowIso),
          updatedAt: new Date(nowIso),
        })
        .where(
          and(
            eq(jobs.id, decoded.jobId),
            eq(jobs.jobType, DESIGN_CAMPAIGN_JOB_TYPE),
            eq(jobs.status, 'QUEUED'),
          ),
        )
        .returning(JOB_SELECT_COLUMNS);

      return updated ? decodeCampaignJobRow(updated) : undefined;
    });
  }

  async listInterruptedRunningJobs(): Promise<readonly PersistedCampaignJobState[]> {
    const rows = await this.db
      .select(JOB_SELECT_COLUMNS)
      .from(jobs)
      .where(and(eq(jobs.jobType, DESIGN_CAMPAIGN_JOB_TYPE), eq(jobs.status, 'RUNNING')))
      .orderBy(asc(jobs.createdAt));

    return rows.map(decodeCampaignJobRow);
  }

  async hasAnyActiveRemoteAttempt(excludeJobId?: string): Promise<boolean> {
    const rows = await this.db
      .select(JOB_SELECT_COLUMNS)
      .from(jobs)
      .where(
        and(
          eq(jobs.jobType, DESIGN_CAMPAIGN_JOB_TYPE),
          inArray(jobs.status, ['RUNNING', 'FAILED_RETRYABLE']),
        ),
      );

    for (const row of rows) {
      if (excludeJobId && row.id === excludeJobId) continue;
      const decoded = decodeCampaignJobRow(row);
      if (hasUnresolvedWorkerAttempt(decoded.slots)) {
        return true;
      }
    }
    return false;
  }

  async saveState(
    nextState: PersistedCampaignJobState,
    expectedStateVersion: number,
  ): Promise<PersistedCampaignJobState> {
    const { result } = encodeCampaignJobColumns(nextState);
    const updated = await this.db
      .update(jobs)
      .set({
        status: nextState.dbStatus,
        stage: nextState.dbStage,
        result,
        errorCode: nextState.errorCode ?? null,
        errorMessage: nextState.errorMessage ?? null,
        updatedAt: new Date(nextState.updatedAt),
        ...(nextState.startedAt ? { startedAt: new Date(nextState.startedAt) } : {}),
        ...(nextState.completedAt ? { completedAt: new Date(nextState.completedAt) } : {}),
      })
      .where(
        and(
          eq(jobs.id, nextState.jobId),
          eq(jobs.jobType, DESIGN_CAMPAIGN_JOB_TYPE),
          sql`(${jobs.result}->>'stateVersion')::int = ${expectedStateVersion}`,
        ),
      )
      .returning(JOB_SELECT_COLUMNS);

    if (!updated[0]) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_PERSISTENCE_CONFLICT',
        `Optimistic concurrency conflict saving campaign job ${nextState.jobId} (expected stateVersion ${expectedStateVersion}).`,
        true,
      );
    }

    return decodeCampaignJobRow(updated[0]);
  }
}
