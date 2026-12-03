import { createHash, randomUUID } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { assets, jobs, products, projects, scripts, users } from '../../../../../shared/database/schema';
import type { VideoAdmission, VideoRemoteAttempts } from '../../../application/ports';
import { VideoCommandError, videoJobType, type Attempt, type VerifiedVideo, type VideoArtifact,
  type PreparedVideo, type VideoRequest, type VideoSnapshot, type VideoStatus } from '../../../domain/model';
import { videoDigest } from '../../../domain/preparation-digest';
import type { RemoteIntent, RemoteObservation, RemoteReceipt, RemoteRun } from '../../../domain/remote';
import { mediaAssetId, mediaKey, type AssembledVideo, type MediaFailureCode, type MediaLease, type MediaManifest,
  type MediaSource } from '../../../domain/media';
import { controlVideoRevocations } from './postgres-schema';

export type VideoTransaction = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
type Job = typeof jobs.$inferSelect;
type Project = typeof projects.$inferSelect;
type AttemptState = { id: string; expiresAt: string; phase: 'reserved' | 'submitting' | 'closed' };
type PreparationRecord =
  | { outcome: 'ready'; at: string; value: PreparedVideo; reusedFrom?: string }
  | { outcome: 'failed'; at: string; code: string };
type AttemptOutcome = {
  kind: 'preflight-failed' | 'submission-authorized' | 'not-submitted' | 'failed' | 'succeeded';
  at: string;
  code?: string;
  preparationId?: string;
  publishedAssetId?: string;
};
type Payload = {
  ownerId: string;
  fingerprint: string;
  snapshot: VideoSnapshot;
  snapshotDigest?: string;
  preparationRequired?: boolean;
  remoteRequired?: boolean;
  mediaRequired?: boolean;
  remoteRuns?: Record<string, RemoteRun>;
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
const maxMediaClaims = 3;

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

function withRemoteRun(payload: Payload, attemptId: string, run: RemoteRun): Payload {
  return { ...payload, remoteRuns: { ...payload.remoteRuns, [attemptId]: run } };
}

function isPrepared(attempt: Attempt, payload: Payload): boolean {
  const record = payload.preparations?.[attempt.attemptId];
  return record?.outcome === 'ready' && record.value.id === attempt.preparation?.id
    && matchesPreparation(attempt, record.value);
}

function statusOf(job: Job, payload: Payload): VideoStatus {
  const state = payload.attemptState;
  const holding = state?.phase === 'submitting' && !payload.remoteRuns?.[state.id]?.remoteCompleted;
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

function updateObservations(run: RemoteRun, observations: RemoteObservation[], now: Date) {
  const successes = new Set<string>();
  for (const note of observations) {
    const prompt = run.prompts.find(item => item.sceneId === note.sceneId && item.state === 'accepted' && item.promptId === note.promptId);
    if (!prompt || ((prompt.observation === 'failed' || prompt.observation === 'succeeded') && note.kind !== prompt.observation)) continue;
    prompt.observation = note.kind;
    prompt.observedAt = now.toISOString();
    if (note.kind === 'succeeded') successes.add(prompt.sceneId);
  }
  return successes.size === run.prompts.length;
}

function orderedSources(run: RemoteRun, sources: MediaSource[]) {
  if (sources.length !== run.prompts.length || new Set(sources.map(source => source.sceneId)).size !== sources.length) return;
  const result: MediaSource[] = [];
  for (const prompt of run.prompts) {
    const source = sources.find(item => item.sceneId === prompt.sceneId);
    if (!source || prompt.state !== 'accepted' || prompt.observation !== 'succeeded' || source.promptId !== prompt.promptId
      || source.payloadDigest !== prompt.payloadDigest || source.endpointKey !== run.endpointKey
      || !sha256.test(source.sha256) || !Number.isSafeInteger(source.sizeBytes) || source.sizeBytes < 1) return;
    result.push(source);
  }
  return result;
}

function validMediaManifest(run: RemoteRun, attempt: Attempt, artifact: AssembledVideo): boolean {
  const { media, mediaPlan: plan } = run;
  const manifest = artifact.manifest;
  if (!media || !plan || manifest.snapshotDigest !== attempt.snapshotDigest || manifest.specDigest !== plan.specDigest
    || manifest.configurationDigest !== media.configurationDigest || manifest.profile.width !== plan.width
    || manifest.profile.height !== plan.height || manifest.profile.fps !== plan.fps
    || manifest.profile.aspectRatio !== plan.aspectRatio || manifest.profile.audio !== plan.audio
    || manifest.profile.codec !== 'h264' || manifest.profile.pixelFormat !== 'yuv420p'
    || manifest.output.frames !== Math.round(plan.durationSeconds * plan.fps)
    || Math.abs(manifest.output.frames * 1000 / plan.fps - artifact.durationMs) > 1
    || manifest.output.sha256 !== artifact.sha256 || manifest.output.sizeBytes !== artifact.sizeBytes
    || manifest.output.durationMs !== artifact.durationMs || manifest.scenes.length !== media.sources.length) return false;
  return manifest.scenes.every((scene, index) => {
    const s = media.sources[index]!, bound = plan.scenes[index]!;
    return scene.sceneId === s.sceneId && scene.promptId === s.promptId && scene.endpointKey === s.endpointKey
      && scene.payloadDigest === s.payloadDigest && scene.sha256 === s.sha256 && scene.sizeBytes === s.sizeBytes
      && sha256.test(scene.normalizedSha256) && scene.startFrame === Math.round(bound.startSeconds * plan.fps)
      && scene.endFrame === Math.round(bound.endSeconds * plan.fps) && Number.isFinite(scene.sourceSeconds) && scene.sourceSeconds > 0
      && Math.abs((scene.endFrame - scene.startFrame) / plan.fps - scene.normalizedSeconds) <= 0.001;
  });
}

/** Project lock serializes admission, revocation and attempt transitions across processes. */
export class PostgresControlVideo implements VideoAdmission, VideoRemoteAttempts {
  constructor(private readonly db: RecutDatabase, private readonly readSnapshot: SnapshotReader,
    private readonly preparationRequired = false, private readonly remoteRequired = false, private readonly mediaRequired = false) {}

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
        payload: { ownerId, fingerprint, snapshot, snapshotDigest: videoDigest(snapshot),
          preparationRequired: this.preparationRequired, remoteRequired: this.remoteRequired, mediaRequired: this.mediaRequired },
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
      if (payload.remoteRequired && !this.remoteRequired) return undefined;
      if (payload.mediaRequired && !this.mediaRequired) return undefined;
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
          remoteRequired: this.remoteRequired || Boolean(payload.remoteRequired),
          mediaRequired: this.mediaRequired || Boolean(payload.mediaRequired),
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
      if (job.status !== 'RUNNING' || state?.id !== attempt.attemptId || state.phase !== 'reserved') return;
      const preflight = payload.remoteRequired && isPrepared(attempt, payload);
      if (payload.preparations?.[state.id] && !preflight) return;
      const allowed = await authorized(tx, project, payload);
      const now = await clock(tx);
      const safeCode = /^(?:GEN|VIDEO)_[A-Z0-9_]{1,64}$/.test(code) ? code : 'VIDEO_PREPARATION_FAILED';
      const closed = preflight ? recordEvidence(payload, { ...state, phase: 'closed' },
        { kind: 'preflight-failed', code: safeCode, at: now.toISOString(), preparationId: attempt.preparation?.id })
        : preparationFailure(payload, state, now, safeCode);
      await fail(tx, job, closed, now, allowed && retryable);
    });
  }

  async authorizeSubmission(attempt: Attempt): Promise<boolean> {
    return await this.withJob(attempt.jobId, async (tx, job, project, payload) => {
      const state = payload.attemptState;
      if (this.remoteRequired || payload.remoteRequired || job.status !== 'RUNNING'
        || state?.id !== attempt.attemptId || state.phase !== 'reserved'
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
      const run = state && payload.remoteRuns?.[state.id];
      if (job.status !== 'RUNNING' || !state || Date.parse(run?.deadline ?? state.expiresAt) > now.getTime()) return false;
      if (state.phase === 'submitting') {
        const record = payload.preparations?.[state.id];
        const expired = run?.remoteCompleted ? recordEvidence(payload, { ...state, phase: 'closed' }, {
          kind: 'failed', at: now.toISOString(), preparationId: record?.outcome === 'ready' ? record.value.id : undefined,
          code: 'VIDEO_MEDIA_TIMEOUT',
        }) : payload;
        await fail(tx, job, expired, now, false);
      }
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
      if (payload.remoteRuns?.[attempt.attemptId] || !isUnresolved(job, state, attempt.attemptId)
        || !matchesSnapshot(job, payload, attempt)) return false;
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
      if (payload.remoteRuns?.[attempt.attemptId] || !isUnresolved(job, state, attempt.attemptId)) return false;
      return this.publishArtifact(tx, job, project, payload, state, attempt, artifact, state.expiresAt);
    }) ?? false;
  }

  async beginRemote(attempt: Attempt, intent: RemoteIntent): Promise<boolean> {
    return await this.withJob(attempt.jobId, async (tx, job, project, payload) => {
      const state = payload.attemptState;
      const plan = intent.mediaPlan;
      if (!this.remoteRequired || job.status !== 'RUNNING' || state?.id !== attempt.attemptId || state.phase !== 'reserved'
        || !matchesSnapshot(job, payload, attempt) || !isPrepared(attempt, payload)
        || (payload.mediaRequired && (!this.mediaRequired || !plan || plan.specDigest !== attempt.preparation?.specDigest
          || plan.scenes.length !== intent.prompts.length
          || plan.scenes.some((scene, index) => scene.sceneId !== intent.prompts[index]?.sceneId)))
        || intent.preparedWorkflowDigest !== attempt.preparation?.workflowDigest
        || intent.uploadDigest !== payload.snapshot.source.heroSha256 || !sha256.test(intent.endpointKey)
        || !Number.isSafeInteger(intent.executionMs) || intent.executionMs < 1_000 || intent.executionMs > 86_400_000
        || !intent.prompts.length || intent.prompts.length > 20
        || new Set(intent.prompts.map(prompt => prompt.sceneId)).size !== intent.prompts.length
        || new Set(intent.prompts.map(prompt => prompt.clientId)).size !== intent.prompts.length
        || intent.prompts.some(prompt => !sha256.test(prompt.graphDigest) || !sha256.test(prompt.payloadDigest)
          || !prompt.sceneId || !prompt.clientId || prompt.outputNodeIds.length !== 1)) return false;
      const allowed = await authorized(tx, project, payload);
      const now = await clock(tx);
      if (!allowed || !(Date.parse(state.expiresAt) > now.getTime())) {
        await fail(tx, job, preparationFailure(payload, state, now, 'VIDEO_DISPATCH_UNAVAILABLE'), now, allowed);
        return false;
      }
      const run: RemoteRun = { ...intent, deadline: new Date(now.getTime() + intent.executionMs).toISOString(),
        dispatchFinished: false, prompts: intent.prompts.map(prompt => ({ ...prompt, state: 'ready' })) };
      const submitting = recordEvidence(withRemoteRun(payload, state.id, run), { ...state, phase: 'submitting' },
        { kind: 'submission-authorized', at: now.toISOString(), preparationId: attempt.preparation?.id });
      await tx.update(jobs).set({ payload: submitting, updatedAt: now }).where(eq(jobs.id, job.id));
      return true;
    }) ?? false;
  }

  private async withRemote<T>(attempt: Attempt, work: (tx: VideoTransaction, job: Job, project: Project,
    payload: Payload, state: AttemptState, run: RemoteRun) => Promise<T | undefined>) {
    return this.withJob(attempt.jobId, async (tx, job, project, payload) => {
      const state = payload.attemptState;
      const run = payload.remoteRuns?.[attempt.attemptId];
      if (!isUnresolved(job, state, attempt.attemptId) || !run
        || !matchesSnapshot(job, payload, attempt) || !isPrepared(attempt, payload)) return undefined;
      return work(tx, job, project, payload, state, run);
    });
  }

  async claimRemotePrompt(attempt: Attempt, sceneId: string): Promise<boolean> {
    return await this.withRemote(attempt, async (tx, job, project, payload, state, run) => {
      const next = run.prompts.find(prompt => prompt.state !== 'accepted');
      if (job.status !== 'RUNNING' || run.dispatchFinished || next?.state !== 'ready' || next.sceneId !== sceneId
        || !await authorized(tx, project, payload)) return false;
      const now = await clock(tx);
      if (!(now.getTime() < Math.min(Date.parse(state.expiresAt), Date.parse(run.deadline)))) return false;
      next.state = 'sending';
      next.sendingAt = now.toISOString();
      await tx.update(jobs).set({ payload: withRemoteRun(payload, state.id, run), updatedAt: now }).where(eq(jobs.id, job.id));
      return true;
    }) ?? false;
  }

  async recordRemoteReceipt(attempt: Attempt, sceneId: string, receipt: RemoteReceipt): Promise<boolean> {
    return await this.withRemote(attempt, async (tx, job, _project, payload, state, run) => {
      const prompt = run.prompts.find(item => item.sceneId === sceneId);
      if (prompt?.state !== 'sending') return false;
      if (receipt.kind === 'accepted') {
        if (!/^[A-Za-z0-9_-]{1,100}$/.test(receipt.promptId)
          || run.prompts.some(item => item.promptId === receipt.promptId)) return false;
        prompt.promptId = receipt.promptId;
      }
      const now = await clock(tx);
      prompt.state = receipt.kind;
      prompt.receiptAt = now.toISOString();
      await tx.update(jobs).set({ payload: withRemoteRun(payload, state.id, run), updatedAt: now })
        .where(eq(jobs.id, job.id));
      return true;
    }) ?? false;
  }

  async finishRemoteDispatch(attempt: Attempt): Promise<void> {
    await this.withRemote(attempt, async (tx, job, _project, payload, state, run) => {
      run.dispatchFinished = true;
      for (const prompt of run.prompts) if (prompt.state === 'ready') prompt.state = 'skipped';
      const now = await clock(tx);
      const updated = withRemoteRun(payload, state.id, run);
      if (run.prompts.every(prompt => prompt.state === 'rejected' || prompt.state === 'skipped')) {
        await fail(tx, job, recordEvidence(updated, { ...state, phase: 'closed' }, {
          kind: 'not-submitted', at: now.toISOString(), preparationId: attempt.preparation?.id,
        }), now, false);
      } else await tx.update(jobs).set({ payload: updated, updatedAt: now }).where(eq(jobs.id, job.id));
    });
  }

  async claimRemoteMonitor(attempt: Attempt, endpointKey: string, duration: number): Promise<RemoteRun | undefined> {
    return this.withRemote(attempt, async (tx, job, _project, payload, state, run) => {
      if (run.endpointKey !== endpointKey || !Number.isSafeInteger(duration) || duration < 100 || duration > 120_000) return undefined;
      const now = await clock(tx);
      if (run.monitor && Date.parse(run.monitor.expiresAt) > now.getTime()) return undefined;
      if (!run.dispatchFinished) {
        if (Date.parse(state.expiresAt) > now.getTime() && Date.parse(run.deadline) > now.getTime()) return undefined;
        // The dispatch lease is gone. A monitor only reads existing executions.
        run.dispatchFinished = true;
        for (const prompt of run.prompts) if (prompt.state === 'ready') prompt.state = 'skipped';
      }
      run.monitor = { token: randomUUID(), expiresAt: new Date(now.getTime() + duration).toISOString() };
      const updated = withRemoteRun(payload, state.id, run);
      if (job.status === 'RUNNING' && !(Date.parse(run.deadline) > now.getTime())) {
        if (run.remoteCompleted) {
          delete run.monitor;
          await fail(tx, job, recordEvidence(withRemoteRun(payload, state.id, run), { ...state, phase: 'closed' }, {
            kind: 'failed', at: now.toISOString(), preparationId: attempt.preparation?.id, code: 'VIDEO_MEDIA_TIMEOUT',
          }), now, false);
          return undefined;
        }
        await fail(tx, job, updated, now, false);
      }
      else await tx.update(jobs).set({ payload: updated, updatedAt: now }).where(eq(jobs.id, job.id));
      return run;
    });
  }

  async finishRemoteMonitor(attempt: Attempt, token: string, observations: RemoteObservation[], artifact?: VerifiedVideo): Promise<boolean> {
    return await this.withRemote(attempt, async (tx, job, project, payload, state, run) => {
      const now = await clock(tx);
      if (run.monitor?.token !== token || !(Date.parse(run.monitor.expiresAt) > now.getTime())) return false;
      delete run.monitor;
      const currentSuccess = updateObservations(run, observations, now);
      const allSucceeded = run.prompts.every(prompt => prompt.observation === 'succeeded');
      if (payload.mediaRequired && allSucceeded) run.remoteCompleted = true;
      const updated = withRemoteRun(payload, state.id, run);
      if (!payload.mediaRequired && allSucceeded && artifact && currentSuccess && validArtifact(job, attempt, artifact)
        && artifact.preparationId === attempt.preparation?.id)
        return this.publishArtifact(tx, job, project, updated, state, attempt, artifact, run.deadline);

      const terminal = run.prompts.every(prompt => prompt.state === 'skipped' || prompt.state === 'rejected'
        || prompt.observation === 'succeeded' || prompt.observation === 'failed');
      const deadline = !(Date.parse(run.deadline) > now.getTime());
      if (terminal && (!allSucceeded || deadline || job.status === 'FAILED_FINAL' || !await authorized(tx, project, payload))) {
        await fail(tx, job, recordEvidence(updated, { ...state, phase: 'closed' }, {
          kind: allSucceeded ? 'succeeded' : 'failed', at: now.toISOString(), preparationId: attempt.preparation?.id,
        }), now, false);
      } else if (deadline && job.status === 'RUNNING') await fail(tx, job, updated, now, false);
      else await tx.update(jobs).set({ payload: updated, updatedAt: now }).where(eq(jobs.id, job.id));
      return false;
    }) ?? false;
  }

  async claimRemoteMedia(attempt: Attempt, token: string, observations: RemoteObservation[], sources: MediaSource[],
    configurationDigest: string, duration: number): Promise<MediaLease | undefined> {
    return this.withRemote(attempt, async (tx, job, project, payload, state, run) => {
      if (!this.mediaRequired || !payload.mediaRequired || !run.mediaPlan || job.status !== 'RUNNING'
        || run.monitor?.token !== token || !mediaAssetId.test(token) || !sha256.test(configurationDigest)
        || !Number.isSafeInteger(duration) || duration < 100 || duration > leaseMs || !await authorized(tx, project, payload)) return;
      const now = await clock(tx), deadline = Date.parse(run.deadline);
      if (!(Date.parse(run.monitor.expiresAt) > now.getTime()) || !(deadline > now.getTime())
        || !updateObservations(run, observations, now)) return;
      const ordered = orderedSources(run, sources);
      if (!ordered || (run.media && (run.media.configurationDigest !== configurationDigest
        || videoDigest(run.media.sources) !== videoDigest(ordered)))) return;
      run.remoteCompleted = true;
      run.media ??= { configurationDigest, sources: ordered, candidates: [] };
      if (run.media.candidates.includes(token)) return;
      if (run.media.candidates.length >= maxMediaClaims) {
        await fail(tx, job, recordEvidence(withRemoteRun(payload, state.id, run), { ...state, phase: 'closed' }, {
          kind: 'failed', at: now.toISOString(), preparationId: attempt.preparation?.id, code: 'VIDEO_MEDIA_RETRIES_EXHAUSTED',
        }), now, false);
        return;
      }
      run.media.candidates.push(token);
      // A single transition hands the still-current monitor a bounded local media lease.
      run.monitor.expiresAt = new Date(Math.min(deadline, now.getTime() + duration)).toISOString();
      await tx.update(jobs).set({ payload: withRemoteRun(payload, state.id, run), updatedAt: now }).where(eq(jobs.id, job.id));
      return { assetId: token, sources: ordered };
    });
  }

  async finishRemoteMedia(attempt: Attempt, token: string,
    outcome: AssembledVideo | { code: MediaFailureCode; retryable: boolean }): Promise<boolean> {
    return await this.withRemote(attempt, async (tx, job, project, payload, state, run) => {
      const now = await clock(tx);
      if (!this.mediaRequired || !payload.mediaRequired || !run.remoteCompleted || !run.media?.candidates.includes(token)
        || run.monitor?.token !== token || !(Date.parse(run.monitor.expiresAt) > now.getTime())) return false;
      delete run.monitor;
      if ('assetId' in outcome && outcome.assetId === token && outcome.storageKey === mediaKey(token)
        && validArtifact(job, attempt, outcome) && outcome.preparationId === attempt.preparation?.id
        && validMediaManifest(run, attempt, outcome)) {
        return this.publishArtifact(tx, job, project, withRemoteRun(payload, state.id, run), state,
          attempt, outcome, run.deadline, outcome.manifest);
      }
      const code = 'code' in outcome && /^VIDEO_MEDIA_[A-Z_]{1,32}$/.test(outcome.code) ? outcome.code : 'VIDEO_MEDIA_QUALITY';
      run.media.lastFailure = code;
      const updated = withRemoteRun(payload, state.id, run);
      if ('retryable' in outcome && outcome.retryable && run.media.candidates.length < maxMediaClaims
        && job.status === 'RUNNING' && Date.parse(run.deadline) > now.getTime() && await authorized(tx, project, payload)) {
        await tx.update(jobs).set({ payload: updated, updatedAt: now }).where(eq(jobs.id, job.id));
      } else {
        await fail(tx, job, recordEvidence(updated, { ...state, phase: 'closed' }, {
          kind: 'failed', at: now.toISOString(), preparationId: attempt.preparation?.id, code,
        }), now, false);
      }
      return false;
    }) ?? false;
  }

  async discardableMedia(jobId: string, attemptId: string): Promise<string[]> {
    return await this.withJob(jobId, async (tx, job, _project, payload) => {
      const run = payload.remoteRuns?.[attemptId];
      if (!run?.media) return [];
      const now = await clock(tx);
      const current = isUnresolved(job, payload.attemptState, attemptId) && run.monitor
        && Date.parse(run.monitor.expiresAt) > now.getTime() ? run.monitor.token : undefined;
      const candidates = run.media.candidates.filter(id => mediaAssetId.test(id) && id !== current);
      if (!candidates.length) return [];
      const published = await tx.select({ id: assets.id }).from(assets).where(inArray(assets.id, candidates));
      return candidates.filter(id => !published.some(asset => asset.id === id)
        && payload.executionEvidence?.[attemptId]?.publishedAssetId !== id);
    }) ?? [];
  }

  private async publishArtifact(tx: VideoTransaction, job: Job, project: Project, payload: Payload,
    state: AttemptState, attempt: Attempt, artifact: VerifiedVideo, deadline: string, manifest?: MediaManifest): Promise<boolean> {
    if (!validArtifact(job, attempt, artifact)) return false;
    const record = payload.preparations?.[state.id];
    const preparation = record?.outcome === 'ready' ? record.value : undefined;
    if (!matchesSnapshot(job, payload, attempt) || artifact.preparationId !== preparation?.id
      || (preparation && !matchesPreparation(attempt, preparation))
      || ((this.preparationRequired || payload.preparationRequired) && !preparation)) return false;
    const canPublish = await authorized(tx, project, payload);
    const now = await clock(tx);
    const closed = { ...state, phase: 'closed' as const };
    const evidence = { kind: 'succeeded' as const, at: now.toISOString(), preparationId: preparation?.id };
    if (job.status !== 'RUNNING' || !(Date.parse(deadline) > now.getTime()) || !canPublish) {
      // Verified terminal evidence can release the hold, but cannot restore publication authority.
      const code = manifest ? canPublish ? 'VIDEO_MEDIA_TIMEOUT' : 'VIDEO_MEDIA_PUBLICATION_UNAUTHORIZED' : undefined;
      await fail(tx, job, recordEvidence(payload, closed, { ...evidence, ...(code && { code }) }), now, false);
      return false;
    }
    await tx.insert(assets).values({ id: artifact.assetId, projectId: job.projectId, uploadedBy: payload.ownerId,
      assetType: 'video', storageProvider: 'other', storageKey: artifact.storageKey, mimeType: artifact.mediaType,
      sizeBytes: BigInt(artifact.sizeBytes), durationMs: artifact.durationMs, checksum: artifact.sha256, status: 'ready',
      metadata: { jobId: job.id, attemptId: state.id, source: payload.snapshot.source,
        generationSpecRef: preparation?.specDigest ?? artifact.generationSpecRef,
        technicalHandoffRef: preparation?.handoffDigest ?? artifact.technicalHandoffRef,
        preparationId: preparation?.id,
        remote: payload.remoteRuns?.[state.id]?.prompts.map(({ sceneId, promptId, payloadDigest }) => ({ sceneId, promptId, payloadDigest })),
        endpointKey: payload.remoteRuns?.[state.id]?.endpointKey, ...(manifest && { assembly: manifest }) }, createdAt: now });
    const published = recordEvidence(payload, closed, { ...evidence, publishedAssetId: artifact.assetId });
    await tx.update(jobs).set({ status: 'SUCCEEDED', stage: null, payload: published, result: bareArtifact(artifact),
      updatedAt: now, completedAt: now }).where(eq(jobs.id, job.id));
    return true;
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
