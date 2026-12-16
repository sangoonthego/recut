import { randomUUID } from 'node:crypto';
import type {
  CampaignJobRepository,
  CreateCampaignJobResult,
} from '../../../application/ports/campaign-repository';
import type {
  ExecutionLeaseHandle,
  WorkerExecutionLease,
} from '../../../application/ports/execution-lease';
import { DesignCampaignError } from '../../../domain/campaign/campaign-errors';
import { hasUnresolvedWorkerAttempt } from '../../../domain/campaign/campaign-progress';
import {
  updateCampaignState,
  type PersistedCampaignJobState,
} from '../../../domain/campaign/campaign-state';
import { encodeCampaignJobColumns } from './campaign-state-codec';

/**
 * Isolated in-memory CampaignJobRepository implementing CAS optimistic concurrency,
 * owner scoping, idempotency conflict detection, and JSONB codec validation.
 */
export class InMemoryCampaignJobRepository implements CampaignJobRepository {
  private readonly jobs = new Map<string, PersistedCampaignJobState>();
  private readonly idempotencyIndex = new Map<string, string>();
  private readonly insertionOrder: string[] = [];

  private idempotencyKeyOf(projectId: string, idempotencyKey: string): string {
    return `${projectId}::${idempotencyKey}`;
  }

  async createQueuedJob(state: PersistedCampaignJobState): Promise<CreateCampaignJobResult> {
    // Enforce the same security and schema invariants as Postgres persistence.
    encodeCampaignJobColumns(state);

    const composite = this.idempotencyKeyOf(state.projectId, state.idempotencyKey);
    const existingId = this.idempotencyIndex.get(composite);
    if (existingId) {
      const existing = this.jobs.get(existingId)!;
      if (existing.inputDigest === state.inputDigest) {
        return { state: existing, replayed: true };
      }
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_IDEMPOTENCY_CONFLICT',
        'Idempotency key already used with different campaign generation inputs.',
      );
    }

    this.jobs.set(state.jobId, state);
    this.idempotencyIndex.set(composite, state.jobId);
    this.insertionOrder.push(state.jobId);
    return { state, replayed: false };
  }

  async findOwnedJob(jobId: string, ownerUserId: string): Promise<PersistedCampaignJobState | undefined> {
    const job = this.jobs.get(jobId);
    if (!job || job.ownerUserId !== ownerUserId) return undefined;
    return job;
  }

  async findJobById(jobId: string): Promise<PersistedCampaignJobState | undefined> {
    return this.jobs.get(jobId);
  }

  async claimNextQueuedJob(nowIso: string): Promise<PersistedCampaignJobState | undefined> {
    for (const jobId of this.insertionOrder) {
      const job = this.jobs.get(jobId);
      if (job && job.dbStatus === 'QUEUED') {
        const claimed = updateCampaignState(
          job,
          {
            dbStatus: 'RUNNING',
            outcome: 'RUNNING',
            startedAt: nowIso,
          },
          nowIso,
        );
        encodeCampaignJobColumns(claimed);
        this.jobs.set(jobId, claimed);
        return claimed;
      }
    }
    return undefined;
  }

  async listInterruptedRunningJobs(): Promise<readonly PersistedCampaignJobState[]> {
    const running: PersistedCampaignJobState[] = [];
    for (const jobId of this.insertionOrder) {
      const job = this.jobs.get(jobId);
      if (job && job.dbStatus === 'RUNNING') {
        running.push(job);
      }
    }
    return running;
  }

  async hasAnyActiveRemoteAttempt(excludeJobId?: string): Promise<boolean> {
    for (const job of this.jobs.values()) {
      if (excludeJobId && job.jobId === excludeJobId) continue;
      if (job.dbStatus === 'RUNNING' || job.dbStatus === 'FAILED_RETRYABLE') {
        if (hasUnresolvedWorkerAttempt(job.slots)) {
          return true;
        }
      }
    }
    return false;
  }

  async saveState(
    nextState: PersistedCampaignJobState,
    expectedStateVersion: number,
  ): Promise<PersistedCampaignJobState> {
    const current = this.jobs.get(nextState.jobId);
    if (!current || current.stateVersion !== expectedStateVersion) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_PERSISTENCE_CONFLICT',
        `Campaign state version conflict for job ${nextState.jobId} (expected ${expectedStateVersion}).`,
        true,
      );
    }
    encodeCampaignJobColumns(nextState);
    this.jobs.set(nextState.jobId, nextState);
    return nextState;
  }
}

/**
 * Single-instance in-process Worker execution lease (`maxConcurrency = 1`) with TTL expiry
 * and stale-token fencing for tests and single-node local development.
 * Note: Cannot fence separate OS processes or standalone CLI scripts (`smoke-hero.ps1` / `client.py`).
 */
export class InProcessWorkerLease implements WorkerExecutionLease {
  private current: {
    readonly leaseKey: string;
    readonly holderId: string;
    readonly token: string;
    readonly acquiredAt: string;
    expiresAtMs: number;
  } | null = null;

  constructor(
    private readonly leaseKey = 'design-worker:default',
    private readonly now: () => Date = () => new Date(),
  ) {}

  async acquire(holderId: string, ttlMs: number): Promise<ExecutionLeaseHandle | undefined> {
    const nowMs = this.now().getTime();
    if (this.current && this.current.expiresAtMs > nowMs) {
      return undefined;
    }
    const acquiredAt = new Date(nowMs).toISOString();
    const expiresAtMs = nowMs + ttlMs;
    const token = randomUUID();
    this.current = {
      leaseKey: this.leaseKey,
      holderId,
      token,
      acquiredAt,
      expiresAtMs,
    };
    return Object.freeze({
      leaseKey: this.leaseKey,
      holderId,
      token,
      acquiredAt,
      expiresAt: new Date(expiresAtMs).toISOString(),
    });
  }

  async renew(handle: ExecutionLeaseHandle, ttlMs: number): Promise<ExecutionLeaseHandle | undefined> {
    const nowMs = this.now().getTime();
    if (
      !this.current
      || this.current.token !== handle.token
      || this.current.holderId !== handle.holderId
      || this.current.expiresAtMs <= nowMs
    ) {
      return undefined;
    }
    const expiresAtMs = nowMs + ttlMs;
    this.current.expiresAtMs = expiresAtMs;
    return Object.freeze({
      ...handle,
      expiresAt: new Date(expiresAtMs).toISOString(),
    });
  }

  async isHeld(handle: ExecutionLeaseHandle): Promise<boolean> {
    const nowMs = this.now().getTime();
    return Boolean(
      this.current
      && this.current.token === handle.token
      && this.current.holderId === handle.holderId
      && this.current.expiresAtMs > nowMs,
    );
  }

  async release(handle: ExecutionLeaseHandle): Promise<void> {
    if (this.current && this.current.token === handle.token && this.current.holderId === handle.holderId) {
      this.current = null;
    }
  }
}
