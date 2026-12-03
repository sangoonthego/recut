import { createHash, randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { assets, jobs, products, projects, scripts, users } from '../../../../../shared/database/schema';
import type { VideoAdmission, VideoAttempts } from '../../../application/ports';
import { VideoCommandError, videoJobType, type Attempt, type VerifiedVideo, type VideoArtifact,
  type PreparedVideo, type VideoRequest, type VideoSnapshot, type VideoStatus } from '../../../domain/model';
import { videoDigest } from '../../../domain/preparation-digest';
import { controlVideoRevocations } from './postgres-schema';

export type VideoTransaction = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
type Job = typeof jobs.$inferSelect;
type Project = typeof projects.$inferSelect;
type AttemptState = { id: string; expiresAt: string; phase: 'reserved' | 'submitting' | 'closed' };
type PreparationRecord =
  | { outcome: 'ready'; at: string; value: PreparedVideo; reusedFrom?: string }
  | { outcome: 'failed'; at: string; code: string };
type AttemptOutcome = {
  kind: 'submission-authorized' | 'not-submitted' | 'failed' | 'succeeded';
  at: string;
  preparationId?: string;
  publishedAssetId?: string;
};
type Payload = {
  ownerId: string;
  fingerprint: string;
  snapshot: VideoSnapshot;
  snapshotDigest?: string;
  preparationRequired?: boolean;
  preparations?: Record<string, PreparationRecord>;
  executionEvidence?: Record<string, AttemptOutcome>;
  attemptState?: AttemptState;
  attemptHistory?: string[];
};
type SnapshotReader = (tx: VideoTransaction, ownerId: string, projectId: string, request: VideoRequest) => Promise<VideoSnapshot>;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha256 = /^[a-f0-9]{64}$/;
const digest = (value: readonly unknown[]) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const failureMessage = 'Video generation failed.';
const leaseMs = 120_000;

function payloadOf(job: Job): Payload {
  const value = job.payload as Payload | null;
  if (!value?.snapshot?.source || !value.ownerId || !value.fingerprint) throw new Error('Invalid stored Video snapshot.');
  return value;
}

function bareArtifact(value: VerifiedVideo): VideoArtifact {
  return { assetId: value.assetId, mediaType: value.mediaType, sha256: value.sha256,
    sizeBytes: value.sizeBytes, durationMs: value.durationMs };
}

function validArtifact(job: Job, attempt: Attempt, value: VerifiedVideo): boolean {
  return value.jobId === job.id && value.attemptId === attempt.attemptId && value.projectId === job.projectId
    && uuid.test(value.assetId) && value.mediaType === 'video/mp4' && sha256.test(value.sha256)
    && Number.isSafeInteger(value.sizeBytes) && value.sizeBytes > 0
    && Number.isInteger(value.durationMs) && value.durationMs > 0 && value.durationMs <= 2_147_483_647
    && typeof value.storageKey === 'string' && value.storageKey.trim().length > 0;
}

function attemptOf(job: Job, state: AttemptState): Attempt {
  const payload = payloadOf(job);
  const record = payload.preparations?.[state.id];
  return { jobId: job.id, projectId: job.projectId, attemptId: state.id, snapshot: payload.snapshot,
    snapshotDigest: payload.snapshotDigest ?? videoDigest(payload.snapshot),
    ...(record?.outcome === 'ready' ? { preparation: record.value } : {}) };
}

function matchesSnapshot(job: Job, payload: Payload, attempt: Attempt): boolean {
  const digest = videoDigest(payload.snapshot);
  return job.id === attempt.jobId && job.projectId === attempt.projectId
    && (payload.snapshotDigest ?? digest) === digest && attempt.snapshotDigest === digest
    && videoDigest(attempt.snapshot) === digest;
}

function matchesPreparation(attempt: Attempt, value: PreparedVideo): boolean {
  const { id, ...body } = value;
  return Object.keys(value).length === 9
    && value.jobId === attempt.jobId && value.projectId === attempt.projectId && value.snapshotDigest === attempt.snapshotDigest
    && [id, value.configurationDigest, value.specDigest, value.workflowDigest, value.handoffDigest].every(hash => sha256.test(hash))
    && typeof value.handoffJson === 'string' && value.handoffJson.length <= 2_000_000 && id === videoDigest(body);
}

function preparationFailure(payload: Payload, state: AttemptState, now: Date, code: string): Payload {
  const record = payload.preparations?.[state.id];
  return { ...payload, attemptState: { ...state, phase: 'closed' },
    preparations: { ...payload.preparations, [state.id]: record ?? { outcome: 'failed', at: now.toISOString(), code } } };
}

function recordEvidence(payload: Payload, state: AttemptState, outcome: AttemptOutcome): Payload {
  return { ...payload, attemptState: state,
    executionEvidence: { ...payload.executionEvidence, [state.id]: outcome } };
}

function statusOf(job: Job, payload: Payload): VideoStatus {
  const holding = payload.attemptState?.phase === 'submitting';
  const failed = job.status === 'FAILED_RETRYABLE' || job.status === 'FAILED_FINAL';
  return { jobId: job.id, projectId: job.projectId, source: payload.snapshot.source, state: job.status, attempt: job.attempt,
    createdAt: job.createdAt.toISOString(), updatedAt: job.updatedAt.toISOString(),
    reconciliation: holding ? job.status === 'RUNNING' ? 'PENDING' : 'REQUIRED' : 'NONE',
    ...(job.status === 'SUCCEEDED' ? { result: job.result as VideoArtifact } : {}),
    ...(failed ? { error: { code: 'VIDEO_EXECUTION_FAILED', message: failureMessage, requestId: job.id, details: {} } } : {}),
  };
}

async function clock(tx: VideoTransaction): Promise<Date> {
  const result = await tx.execute<{ epoch_ms: number }>(sql`
    select (extract(epoch from clock_timestamp()) * 1000)::float8 as epoch_ms
  `);
  return new Date(result.rows[0]!.epoch_ms);
}

async function lockProject(tx: VideoTransaction, projectId: string): Promise<Project | undefined> {
  const [project] = await tx.select().from(projects).where(eq(projects.id, projectId)).for('no key update');
  return project;
}

async function hasAdmissionBlock(tx: VideoTransaction, projectId: string): Promise<boolean> {
  const [active] = await tx.select({ id: jobs.id }).from(jobs).where(and(
    eq(jobs.projectId, projectId), eq(jobs.jobType, videoJobType),
    sql`(${jobs.status} in ('QUEUED', 'RUNNING') or (${jobs.status} = 'FAILED_FINAL'
      and ${jobs.payload}->'attemptState'->>'phase' = 'submitting'))`,
  )).limit(1);
  return Boolean(active);
}

async function revoked(tx: VideoTransaction, scriptId: string, revision: number): Promise<boolean> {
  const [record] = await tx.select({ id: controlVideoRevocations.scriptId }).from(controlVideoRevocations)
    .where(and(eq(controlVideoRevocations.scriptId, scriptId), eq(controlVideoRevocations.scriptRevision, revision)));
  return Boolean(record);
}

async function usableHero(tx: VideoTransaction, projectId: string, source: VideoRequest): Promise<boolean> {
  if (!uuid.test(source.heroAssetId)) return false;
  const [asset] = await tx.select().from(assets).where(and(eq(assets.id, source.heroAssetId),
    eq(assets.projectId, projectId))).for('share');
  return Boolean(asset && asset.assetType === 'image' && asset.status === 'ready'
    && asset.checksum === source.heroSha256 && asset.sizeBytes > 0n && asset.storageKey);
}

async function authorized(tx: VideoTransaction, project: Project, payload: Payload): Promise<boolean> {
  const source = payload.snapshot.source;
  if (project.ownerUserId !== payload.ownerId) return false;
  const [owner] = await tx.select({ status: users.status }).from(users).where(eq(users.id, payload.ownerId)).for('share');
  return Boolean(owner && owner.status !== 'disabled') && !await revoked(tx, source.scriptId, source.scriptRevision)
    && await usableHero(tx, project.id, source);
}

async function fail(tx: VideoTransaction, job: Job, payload: Payload, now: Date, retry: boolean) {
  const eligible = retry && job.attempt < job.maxAttempts;
  await tx.update(jobs).set({ payload, status: eligible ? 'FAILED_RETRYABLE' : 'FAILED_FINAL', stage: null,
    updatedAt: now, completedAt: now, errorCode: 'VIDEO_EXECUTION_FAILED', errorMessage: failureMessage })
    .where(eq(jobs.id, job.id));
}

function isUnresolved(job: Job, attempt: AttemptState | undefined, attemptId: string): attempt is AttemptState {
  return attempt?.id === attemptId && attempt.phase === 'submitting'
    && (job.status === 'RUNNING' || job.status === 'FAILED_FINAL');
}

/** Project lock serializes admission, revocation and attempt transitions across processes. */
export class PostgresControlVideo implements VideoAdmission, VideoAttempts {
  constructor(private readonly db: RecutDatabase, private readonly readSnapshot: SnapshotReader,
    private readonly preparationRequired = false) {}

  async accept(ownerId: string, projectId: string, key: string, input: VideoRequest, enabled: boolean): Promise<string> {
    if (!uuid.test(projectId)) throw new VideoCommandError('NOT_FOUND');
    return this.db.transaction(async tx => {
      const [owned] = await tx.select({ id: projects.id }).from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.ownerUserId, ownerId)));
      if (!owned) throw new VideoCommandError('NOT_FOUND');
      // Match Product PUT's product-before-project order. FK checks on the product
      // can still proceed while these rows exclude changes to the creative and media.
      const [product] = await tx.select({ id: products.id }).from(products)
        .where(eq(products.projectId, projectId)).for('no key update');
      const project = await lockProject(tx, projectId);
      if (project?.ownerUserId !== ownerId) throw new VideoCommandError('NOT_FOUND');
      const keyDigest = digest([ownerId, key]);
      const fingerprint = digest([input.scriptId, input.scriptRevision, input.contextDigest, input.heroAssetId, input.heroSha256]);
      const [existing] = await tx.select().from(jobs).where(and(eq(jobs.projectId, projectId),
        eq(jobs.jobType, videoJobType), eq(jobs.idempotencyKey, keyDigest)));
      if (existing) {
        if (payloadOf(existing).fingerprint !== fingerprint) throw new VideoCommandError('IDEMPOTENCY_CONFLICT');
        return existing.id;
      }
      if (await hasAdmissionBlock(tx, projectId)) throw new VideoCommandError('VIDEO_GENERATION_ACTIVE');
      if (!uuid.test(input.scriptId)) throw new VideoCommandError('NOT_FOUND');
      const [script] = await tx.select().from(scripts).where(and(eq(scripts.id, input.scriptId),
        eq(scripts.projectId, projectId), eq(scripts.role, 'control')));
      if (!script) throw new VideoCommandError('NOT_FOUND');
      if (await revoked(tx, input.scriptId, input.scriptRevision)) throw new VideoCommandError('VIDEO_APPROVAL_REVOKED');
      if (script.status === 'draft') throw new VideoCommandError('SCRIPT_NOT_APPROVED');
      if (script.status !== 'confirmed') throw new VideoCommandError('VIDEO_SOURCE_STALE');

      // Script, Angle, Setup and Profile writers share the project lock. Media writers
      // serialize hero assignment on the product lock. The selected asset is also locked.
      if (!product) throw new VideoCommandError('VIDEO_SOURCE_STALE');
      if (!await usableHero(tx, projectId, input)) throw new VideoCommandError('VIDEO_SOURCE_STALE');
      const snapshot = await this.readSnapshot(tx, ownerId, projectId, input);
      if (!enabled) throw new VideoCommandError('VIDEO_GENERATION_DISABLED');
      const id = randomUUID();
      const now = await clock(tx);
      await tx.insert(jobs).values({ id, projectId, jobType: videoJobType, targetType: 'control-script',
        targetId: input.scriptId, status: 'QUEUED', idempotencyKey: keyDigest,
        payload: { ownerId, fingerprint, snapshot, snapshotDigest: videoDigest(snapshot), preparationRequired: this.preparationRequired },
        createdAt: now, updatedAt: now });
      return id;
    });
  }

  async status(ownerId: string, jobId: string): Promise<VideoStatus> {
    if (!uuid.test(jobId)) throw new VideoCommandError('NOT_FOUND');
    const [row] = await this.db.select({ job: jobs }).from(jobs).innerJoin(projects, eq(jobs.projectId, projects.id))
      .where(and(eq(jobs.id, jobId), eq(jobs.jobType, videoJobType), eq(projects.ownerUserId, ownerId)));
    if (!row) throw new VideoCommandError('NOT_FOUND');
    const payload = payloadOf(row.job);
    if (payload.ownerId !== ownerId) throw new VideoCommandError('NOT_FOUND');
    return statusOf(row.job, payload);
  }

  async revoke(ownerId: string, projectId: string, scriptId: string, revision: number): Promise<boolean> {
    if (!uuid.test(projectId) || !uuid.test(scriptId)) return false;
    return this.db.transaction(async tx => {
      const project = await lockProject(tx, projectId);
      if (project?.ownerUserId !== ownerId) return false;
      const [script] = await tx.select({ confirmedAt: scripts.confirmedAt, features: scripts.features }).from(scripts)
        .where(and(eq(scripts.id, scriptId), eq(scripts.projectId, projectId), eq(scripts.role, 'control')));
      if (!script?.confirmedAt || (script.features as { revision?: number } | null)?.revision !== revision) return false;
      await tx.insert(controlVideoRevocations).values({ scriptId, scriptRevision: revision, revokedBy: ownerId,
        revokedAt: await clock(tx) }).onConflictDoNothing();
      return true;
    });
  }

  async reserve(jobId: string): Promise<Attempt | undefined> {
    return this.withJob<Attempt>(jobId, async (tx, job, project, payload) => {
      if (!['QUEUED', 'FAILED_RETRYABLE'].includes(job.status) || job.attempt >= job.maxAttempts) return undefined;
      if (payload.preparationRequired && !this.preparationRequired) return undefined;
      if (job.status === 'FAILED_RETRYABLE' && await hasAdmissionBlock(tx, project.id)) return undefined;
      if (!await authorized(tx, project, payload)) {
        await fail(tx, job, payload, await clock(tx), false);
        return undefined;
      }
      const now = await clock(tx);
      const attemptState: AttemptState = { id: randomUUID(), expiresAt: new Date(now.getTime() + leaseMs).toISOString(),
        phase: 'reserved' };
      await tx.update(jobs).set({ status: 'RUNNING', attempt: job.attempt + 1, startedAt: now, updatedAt: now,
        completedAt: null, errorCode: null, errorMessage: null, stage: 'GENERATING',
        payload: { ...payload, preparationRequired: this.preparationRequired || Boolean(payload.preparationRequired),
          attemptState, attemptHistory: [...(payload.attemptHistory ?? []), attemptState.id] },
      }).where(eq(jobs.id, job.id));
      return attemptOf(job, attemptState);
    });
  }

  async reusablePreparation(attempt: Attempt, configurationDigest: string) {
    return this.withJob(attempt.jobId, async (_tx, job, _project, payload) => {
      const state = payload.attemptState;
      if (job.status !== 'RUNNING' || state?.id !== attempt.attemptId || state.phase !== 'reserved'
        || !matchesSnapshot(job, payload, attempt)) return undefined;
      for (const attemptId of [...(payload.attemptHistory ?? [])].reverse()) {
        const record = payload.preparations?.[attemptId];
        if (record?.outcome === 'ready' && record.value.configurationDigest === configurationDigest
          && matchesPreparation(attempt, record.value)) return { attemptId, value: record.value };
      }
      return undefined;
    });
  }

  async recordPreparation(attempt: Attempt, value: PreparedVideo, reusedFrom?: string): Promise<boolean> {
    return await this.withJob(attempt.jobId, async (tx, job, project, payload) => {
      const state = payload.attemptState;
      if (job.status !== 'RUNNING' || state?.id !== attempt.attemptId || state.phase !== 'reserved'
        || payload.preparations?.[state.id] || !matchesSnapshot(job, payload, attempt) || !matchesPreparation(attempt, value)) return false;
      const previous = reusedFrom ? payload.preparations?.[reusedFrom] : undefined;
      if (reusedFrom && (previous?.outcome !== 'ready' || previous.value.id !== value.id)) return false;
      const allowed = await authorized(tx, project, payload);
      const now = await clock(tx);
      if (!allowed || !(Date.parse(state.expiresAt) > now.getTime())) {
        await fail(tx, job, preparationFailure(payload, state, now,
          allowed ? 'VIDEO_PREPARATION_EXPIRED' : 'VIDEO_PREPARATION_UNAUTHORIZED'), now, allowed);
        return false;
      }
      const record: PreparationRecord = { outcome: 'ready', at: now.toISOString(), value, ...(reusedFrom ? { reusedFrom } : {}) };
      await tx.update(jobs).set({ payload: { ...payload, preparationRequired: true,
        preparations: { ...payload.preparations, [state.id]: record } }, updatedAt: now }).where(eq(jobs.id, job.id));
      return true;
    }) ?? false;
  }

  async failPreparation(attempt: Attempt, code: string, retryable: boolean): Promise<void> {
    await this.withJob(attempt.jobId, async (tx, job, project, payload) => {
      const state = payload.attemptState;
      if (job.status !== 'RUNNING' || state?.id !== attempt.attemptId || state.phase !== 'reserved'
        || payload.preparations?.[state.id]) return;
      const allowed = await authorized(tx, project, payload);
      const now = await clock(tx);
      const safeCode = /^(?:GEN|VIDEO)_[A-Z0-9_]{1,64}$/.test(code) ? code : 'VIDEO_PREPARATION_FAILED';
      await fail(tx, job, preparationFailure(payload, state, now, safeCode), now, allowed && retryable);
    });
  }

  async authorizeSubmission(attempt: Attempt): Promise<boolean> {
    return await this.withJob(attempt.jobId, async (tx, job, project, payload) => {
      const state = payload.attemptState;
      if (job.status !== 'RUNNING' || state?.id !== attempt.attemptId || state.phase !== 'reserved'
        || !matchesSnapshot(job, payload, attempt)) return false;
      const record = payload.preparations?.[state.id];
      if ((this.preparationRequired || payload.preparationRequired || attempt.preparation)
        && (record?.outcome !== 'ready' || !attempt.preparation || record.value.id !== attempt.preparation.id
          || !matchesPreparation(attempt, attempt.preparation))) return false;
      const canSubmit = await authorized(tx, project, payload);
      const now = await clock(tx);
      if (!canSubmit || !(Date.parse(state.expiresAt) > now.getTime())) {
        const closed = payload.preparationRequired
          ? preparationFailure(payload, state, now, canSubmit ? 'VIDEO_PREPARATION_EXPIRED' : 'VIDEO_PREPARATION_UNAUTHORIZED')
          : { ...payload, attemptState: { ...state, phase: 'closed' as const } };
        await fail(tx, job, closed, now, canSubmit);
        return false;
      }
      // This commit is the submission authority point. Recovery must assume a call may follow.
      const submitting = recordEvidence(payload, { ...state, phase: 'submitting' },
        { kind: 'submission-authorized', at: now.toISOString(), preparationId: attempt.preparation?.id });
      await tx.update(jobs).set({ payload: submitting, updatedAt: now })
        .where(eq(jobs.id, job.id));
      return true;
    }) ?? false;
  }

  async expire(jobId: string): Promise<boolean> {
    return await this.withJob(jobId, async (tx, job, _project, payload) => {
      const state = payload.attemptState;
      const now = await clock(tx);
      if (job.status !== 'RUNNING' || !state || Date.parse(state.expiresAt) > now.getTime()) return false;
      if (state.phase === 'submitting') await fail(tx, job, payload, now, false);
      else {
        const closed = payload.preparationRequired ? preparationFailure(payload, state, now, 'VIDEO_PREPARATION_EXPIRED')
          : { ...payload, attemptState: { ...state, phase: 'closed' as const } };
        await fail(tx, job, closed, now, true);
      }
      return true;
    }) ?? false;
  }

  async unresolved(jobId: string, attemptId: string): Promise<Attempt | undefined> {
    if (!uuid.test(jobId)) return undefined;
    const [job] = await this.db.select().from(jobs).where(and(eq(jobs.id, jobId), eq(jobs.jobType, videoJobType)));
    if (!job) return undefined;
    const payload = payloadOf(job);
    const state = payload.attemptState;
    if (!isUnresolved(job, state, attemptId)) return undefined;
    const attempt = attemptOf(job, state);
    if (!matchesSnapshot(job, payload, attempt) || ((this.preparationRequired || payload.preparationRequired)
      && (!attempt.preparation || !matchesPreparation(attempt, attempt.preparation)))) return undefined;
    return attempt;
  }

  async settle(attempt: Attempt, outcome: 'not-submitted' | 'failed'): Promise<boolean> {
    return await this.withJob(attempt.jobId, async (tx, job, project, payload) => {
      const state = payload.attemptState;
      if (!isUnresolved(job, state, attempt.attemptId) || !matchesSnapshot(job, payload, attempt)) return false;
      const record = payload.preparations?.[state.id];
      if (payload.preparationRequired && (record?.outcome !== 'ready' || record.value.id !== attempt.preparation?.id
        || !matchesPreparation(attempt, record.value))) return false;
      const retry = outcome === 'not-submitted' && job.status === 'RUNNING' && await authorized(tx, project, payload);
      const now = await clock(tx);
      const closed = recordEvidence(payload, { ...state, phase: 'closed' },
        { kind: outcome, at: now.toISOString(), preparationId: attempt.preparation?.id });
      await fail(tx, job, closed, now, retry);
      return true;
    }) ?? false;
  }

  async publish(attempt: Attempt, artifact: VerifiedVideo): Promise<boolean> {
    return await this.withJob(attempt.jobId, async (tx, job, project, payload) => {
      const state = payload.attemptState;
      if (!isUnresolved(job, state, attempt.attemptId) || !validArtifact(job, attempt, artifact)) return false;
      const record = payload.preparations?.[state.id];
      const preparation = record?.outcome === 'ready' ? record.value : undefined;
      if (!matchesSnapshot(job, payload, attempt) || artifact.preparationId !== preparation?.id
        || (preparation && !matchesPreparation(attempt, preparation))
        || ((this.preparationRequired || payload.preparationRequired) && !preparation)) return false;
      const canPublish = await authorized(tx, project, payload);
      const now = await clock(tx);
      const closed = { ...state, phase: 'closed' as const };
      const evidence = { kind: 'succeeded' as const, at: now.toISOString(), preparationId: preparation?.id };
      if (job.status !== 'RUNNING' || !(Date.parse(state.expiresAt) > now.getTime()) || !canPublish) {
        // Verified terminal evidence can release the hold, but cannot restore publication authority.
        await fail(tx, job, recordEvidence(payload, closed, evidence), now, false);
        return false;
      }
      await tx.insert(assets).values({ id: artifact.assetId, projectId: job.projectId, uploadedBy: payload.ownerId,
        assetType: 'video', storageProvider: 'other', storageKey: artifact.storageKey, mimeType: artifact.mediaType,
        sizeBytes: BigInt(artifact.sizeBytes), durationMs: artifact.durationMs, checksum: artifact.sha256, status: 'ready',
        metadata: { jobId: job.id, attemptId: state.id, source: payload.snapshot.source,
          generationSpecRef: preparation?.specDigest ?? artifact.generationSpecRef,
          technicalHandoffRef: preparation?.handoffDigest ?? artifact.technicalHandoffRef,
          preparationId: preparation?.id }, createdAt: now });
      const published = recordEvidence(payload, closed, { ...evidence, publishedAssetId: artifact.assetId });
      await tx.update(jobs).set({ status: 'SUCCEEDED', stage: null, payload: published, result: bareArtifact(artifact),
        updatedAt: now, completedAt: now }).where(eq(jobs.id, job.id));
      return true;
    }) ?? false;
  }

  private async withJob<T>(jobId: string,
    work: (tx: VideoTransaction, job: Job, project: Project, payload: Payload) => Promise<T | undefined>,
  ): Promise<T | undefined> {
    if (!uuid.test(jobId)) return undefined;
    return this.db.transaction(async tx => {
      const [initial] = await tx.select({ projectId: jobs.projectId }).from(jobs)
        .where(and(eq(jobs.id, jobId), eq(jobs.jobType, videoJobType)));
      if (!initial) return undefined;
      const project = await lockProject(tx, initial.projectId);
      if (!project) return undefined;
      const [job] = await tx.select().from(jobs).where(and(eq(jobs.id, jobId), eq(jobs.jobType, videoJobType),
        eq(jobs.projectId, project.id))).for('update');
      return job ? work(tx, job, project, payloadOf(job)) : undefined;
    });
  }
}
