import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { validateContract } from '../../../../../../../contracts/runtime';
import type { components } from '../../../../../../../contracts/generated/public';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { aiRuns, creativeSetupVersions, jobs, productProfileVersions, products, projects,
  scripts, scriptScenes } from '../../../../../shared/database/schema';
import { profileRecord } from '../../../../../shared/persistence/postgresProductProfileRepository';
import { creativeSetupRecord } from '../../../../../shared/persistence/postgresCreativeSetupRepository';
import { mapAngles } from '../../../../../shared/persistence/postgresCreativeAngleRepository';
import { profileDto } from '../../../../../workflows/generate-product-profile/mappers';
import { ScriptLifecycleError } from '../../../domain/errors';
import { safeScriptFailureDiagnostic, type ScriptFailureDiagnostic } from '../../../domain/failure-diagnostic';
import type { ScriptContext, ScriptResult, ScriptScene, ScriptSources } from '../../../domain/model';
import { toMilliseconds } from '../../../domain/content-validation';
import { decideConfirm, decideJobChange, decideSave } from '../../../domain/lifecycle';
import { createScriptSnapshot, scriptContextDigest } from '../../../application/input-snapshot';
import type { ScriptSnapshot } from '../../../application/input-snapshot';
import type { ControlScriptRepository, ScriptJob } from '../../../application/ports/repository';
import type { ScriptProviderDescriptor } from '../../../application/ports/provider';

type Tx = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
type Dto = components['schemas'];
type JobRow = typeof jobs.$inferSelect;
type ScriptRow = typeof scripts.$inferSelect;
interface Features {
  schemaVersion: 'control-script-v1'; revision: number; userEdited: boolean; updatedAt: string;
  jobId: string; context: ScriptContext; title: string; durationSeconds: number; cta: string;
}
const jobType = 'CONTROL_SCRIPT';
const failureMessage = 'Control Script generation could not complete.';

function rebuildSnapshot(row: JobRow): ScriptSnapshot | undefined {
  try {
    const rebuilt = createScriptSnapshot(row.payload?.input);
    if (rebuilt.inputDigest !== row.payload?.inputDigest) return undefined;
    validateContract('ControlScriptGenerationInput', rebuilt.snapshot);
    if (rebuilt.snapshot.taskId !== row.id || rebuilt.snapshot.projectId !== row.projectId) return undefined;
    return rebuilt;
  } catch { return undefined; }
}

const claimedJob = (row: JobRow): ScriptJob => ({ id: row.id, projectId: row.projectId,
  attempt: row.attempt, maxAttempts: row.maxAttempts });

/** Caller holds project then Job locks; corruption must commit its final failure. */
async function rejectCorruptInput(tx: Tx, row: JobRow) {
  const timestamp = new Date();
  await tx.update(aiRuns).set({ status: 'failed', errorCode: 'INTERNAL_ERROR', latencyMs: null, completedAt: timestamp })
    .where(and(eq(aiRuns.jobId, row.id), eq(aiRuns.status, 'running')));
  const [updated] = await tx.update(jobs).set({ status: 'FAILED_FINAL', stage: null, errorCode: 'INTERNAL_ERROR',
    errorMessage: failureMessage, updatedAt: timestamp, completedAt: timestamp })
    .where(eq(jobs.id, row.id)).returning();
  return updated;
}

async function failLocked(tx: Tx, job: ScriptJob, runId: string | undefined,
  code: string, retryable: boolean, latencyMs: number | null, diagnostic?: ScriptFailureDiagnostic) {
  const timestamp = new Date();
  const safe = safeScriptFailureDiagnostic(diagnostic);
  const attemptDiagnostic = safe ? { ...safe, attempt: job.attempt, latencyMs } : undefined;
  if (runId) await tx.update(aiRuns).set({ status: 'failed', errorCode: code, latencyMs, completedAt: timestamp,
    ...(attemptDiagnostic ? { config: sql`jsonb_set(coalesce(${aiRuns.config}, '{}'::jsonb),
      '{diagnostic}', ${JSON.stringify(attemptDiagnostic)}::jsonb, true)` } : {}) })
    .where(and(eq(aiRuns.id, runId), eq(aiRuns.jobId, job.id), eq(aiRuns.status, 'running'),
      sql`(${aiRuns.config}->>'attempt')::int = ${job.attempt}`));
  const final = !retryable || job.attempt >= job.maxAttempts;
  let delayMs: number | undefined;
  if (safe?.category === 'provider-busy') delayMs = 2_000;
  if (safe?.httpStatus === 429) delayMs = (safe.retryAfterSeconds ?? 30) * 1_000;
  if (safe?.httpStatus === 503) {
    const backoff = 5_000 * 2 ** (job.attempt - 1) + Math.floor(Math.random() * 1_001);
    delayMs = Math.max(backoff, (safe.retryAfterSeconds ?? 0) * 1_000);
  }
  const retryAt = !final && delayMs !== undefined
    ? new Date(timestamp.getTime() + delayMs).toISOString() : undefined;
  await tx.update(jobs).set({ status: final ? 'FAILED_FINAL' : 'FAILED_RETRYABLE', stage: null,
    ...(retryAt ? { payload: sql`jsonb_set(${jobs.payload}, '{retryAt}', to_jsonb(${retryAt}::text))` } : {}),
    errorCode: code, errorMessage: failureMessage, updatedAt: timestamp, completedAt: final ? timestamp : null })
    .where(and(eq(jobs.id, job.id), eq(jobs.status, 'RUNNING'), eq(jobs.attempt, job.attempt)));
}

async function lockProject(tx: Tx, projectId: string, ownerId?: string) {
  const [row] = await tx.select().from(projects).where(and(eq(projects.id, projectId),
    ...(ownerId ? [eq(projects.ownerUserId, ownerId)] : []))).for('update');
  if (!row) throw new ScriptLifecycleError('NOT_FOUND');
}

async function resolveContext(tx: Tx, projectId: string) {
  const [profile] = await tx.select({ row: productProfileVersions }).from(productProfileVersions)
    .innerJoin(products, eq(products.id, productProfileVersions.productId))
    .where(and(eq(products.projectId, projectId), eq(productProfileVersions.status, 'approved')))
    .orderBy(desc(productProfileVersions.versionNo)).limit(1);
  if (!profile) throw new ScriptLifecycleError('PROFILE_NOT_CONFIRMED');
  const [setup] = await tx.select().from(creativeSetupVersions)
    .where(and(eq(creativeSetupVersions.projectId, projectId), eq(creativeSetupVersions.status, 'approved')))
    .orderBy(desc(creativeSetupVersions.versionNo)).limit(1);
  if (!setup) throw new ScriptLifecycleError('CREATIVE_SETUP_NOT_CONFIRMED');
  const [angleJob] = await tx.select().from(jobs)
    .where(and(eq(jobs.projectId, projectId), eq(jobs.jobType, 'CREATIVE_ANGLE')))
    .orderBy(desc(sql`(${jobs.payload}->>'batch')::int`)).limit(1);
  if (!angleJob || angleJob.status !== 'SUCCEEDED') throw new ScriptLifecycleError('CREATIVE_ANGLE_NOT_CONFIRMED');
  const selected = (await mapAngles(tx, projectId, angleJob.id)).filter(angle => angle.generationId === angleJob.id
    && angle.status === 'selected' && angle.profileId === profile.row.id && angle.setupId === setup.id);
  if (selected.length !== 1) throw new ScriptLifecycleError('CREATIVE_ANGLE_NOT_CONFIRMED');
  return { profile: profileDto(profileRecord(profile.row, projectId)),
    setup: creativeSetupRecord(setup), angle: selected[0]! };
}

async function currentContext(tx: Tx, projectId: string) {
  try { return await resolveContext(tx, projectId); }
  catch (error) {
    if (error instanceof ScriptLifecycleError) return undefined;
    throw error;
  }
}

function contextOf(projectId: string, input: ScriptSources): ScriptContext {
  const context = { profileId: input.profile.id, profileVersion: input.profile.version,
    setupId: input.setup.id, setupVersion: input.setup.version, angleId: input.angle.id,
    angleBatch: input.angle.batch, angleGenerationId: input.angle.generationId };
  return { ...context, contextDigest: scriptContextDigest(projectId, context) };
}

async function latestJob(tx: Tx, projectId: string) {
  const [row] = await tx.select().from(jobs).where(and(eq(jobs.projectId, projectId), eq(jobs.jobType, jobType)))
    .orderBy(desc(jobs.createdAt), desc(jobs.id)).limit(1);
  return row;
}

export async function hasActiveScriptWork(tx: Tx, projectId: string): Promise<boolean> {
  const [active] = await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.projectId, projectId),
    eq(jobs.jobType, jobType), sql`${jobs.status} in ('QUEUED', 'RUNNING')`)).limit(1);
  return Boolean(active);
}

async function mutationState(tx: Tx, scriptId: string, ownerId: string) {
  const [owned] = await tx.select({ projectId: scripts.projectId }).from(scripts)
    .innerJoin(projects, eq(projects.id, scripts.projectId))
    .where(and(eq(scripts.id, scriptId), eq(scripts.role, 'control'), eq(projects.ownerUserId, ownerId)));
  if (!owned) throw new ScriptLifecycleError('NOT_FOUND');
  await lockProject(tx, owned.projectId, ownerId);
  const [row] = await tx.select().from(scripts).where(eq(scripts.id, scriptId)).for('update');
  if (!row) throw new ScriptLifecycleError('NOT_FOUND');
  const activeWork = await hasActiveScriptWork(tx, row.projectId);
  const ctx = await currentContext(tx, row.projectId);
  const [latest] = await tx.select({ version: scripts.versionNo }).from(scripts)
    .where(eq(scripts.projectId, row.projectId)).orderBy(desc(scripts.versionNo)).limit(1);
  const [run] = await tx.select({ input: aiRuns.inputSnapshot }).from(aiRuns).where(eq(aiRuns.id, row.aiRunId!));
  const rebuilt = createScriptSnapshot(run?.input);
  validateContract('ControlScriptGenerationInput', rebuilt.snapshot);
  return { row, features: row.features as Features, script: await scriptDto(tx, row), activeWork,
    currentContextDigest: ctx ? contextOf(row.projectId, ctx as ScriptSources).contextDigest : undefined,
    latestVersion: latest!.version, sources: rebuilt.snapshot };
}

async function insertEditedScenes(tx: Tx, scriptId: string, scenes: ScriptScene[], timestamp: Date) {
  await tx.insert(scriptScenes).values(scenes.map(scene => ({
    id: randomUUID(), scriptId, sortOrder: scene.order, startMs: toMilliseconds(scene.startSeconds),
    endMs: toMilliseconds(scene.endSeconds), functionalRole: scene.functionalRole,
    voiceOver: scene.voiceOver, textOverlay: scene.onScreenText, visualDirection: scene.visualDirection,
    productState: scene.productDirection, metadata: { logicalId: scene.id, isCTA: scene.isCTA, evidence: scene.evidence,
      ...(typeof scene.cameraDirection === 'string' && scene.cameraDirection.length > 0
        ? { cameraDirection: scene.cameraDirection } : {}) }, createdAt: timestamp,
  })));
}

function retryDeadline(row: JobRow): string | undefined {
  const value = row.payload?.retryAt;
  return row.status === 'FAILED_RETRYABLE' && typeof value === 'string' && Number.isFinite(Date.parse(value))
    ? value : undefined;
}

function jobDto(row: JobRow): Dto['Job'] {
  const retryAt = retryDeadline(row);
  const dto: Dto['Job'] = { id: row.id, projectId: row.projectId, state: row.status as Dto['Job']['state'],
    attempt: row.attempt, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
    ...(row.status === 'RUNNING' ? { stage: 'GENERATING' as const } : {}),
    ...(row.result ? { result: row.result as Dto['Job']['result'] } : {}),
    ...(row.errorCode ? { error: { code: row.errorCode, message: failureMessage, details: retryAt ? { retryAt } : {},
      requestId: 'job_' + row.id, retryable: row.status === 'FAILED_RETRYABLE' } } : {}) };
  validateContract('Job', dto);
  return dto;
}

async function scriptDto(tx: Tx, row: ScriptRow): Promise<Dto['ControlScript']> {
  const features = row.features as Features;
  const [run] = await tx.select().from(aiRuns).where(eq(aiRuns.id, row.aiRunId!));
  const scenes = await tx.select().from(scriptScenes).where(eq(scriptScenes.scriptId, row.id))
    .orderBy(asc(scriptScenes.sortOrder));
  const dto: Dto['ControlScript'] = {
    id: row.id, projectId: row.projectId, version: row.versionNo, revision: features.revision,
    status: (row.status === 'confirmed' ? 'approved' : row.status) as Dto['ControlScript']['status'],
    context: features.context, jobId: features.jobId, userEdited: features.userEdited,
    createdAt: row.createdAt.toISOString(), updatedAt: features.updatedAt,
    ...(row.parentScriptId ? { parentScriptId: row.parentScriptId } : {}),
    ...(row.confirmedAt ? { confirmedAt: row.confirmedAt.toISOString() } : {}),
    provenance: run.outputSnapshot!.provenance as Dto['ControlScript']['provenance'],
    content: { title: features.title, language: row.language, durationSeconds: features.durationSeconds, cta: features.cta,
      scenes: scenes.map(scene => {
        const metadata = scene.metadata!;
        return { id: metadata.logicalId as string, order: scene.sortOrder, startSeconds: scene.startMs / 1000,
          endSeconds: scene.endMs / 1000, functionalRole: scene.functionalRole as Dto['ControlScript']['content']['scenes'][number]['functionalRole'],
          voiceOver: scene.voiceOver ?? '', onScreenText: scene.textOverlay ?? '', visualDirection: scene.visualDirection!,
          productDirection: scene.productState as Dto['ControlScript']['content']['scenes'][number]['productDirection'],
          isCTA: metadata.isCTA as boolean, evidence: metadata.evidence as Dto['ControlScript']['content']['scenes'][number]['evidence'],
          ...(typeof metadata.cameraDirection === 'string' && metadata.cameraDirection.length > 0
            ? { cameraDirection: metadata.cameraDirection } : {}) };
      }) },
  };
  validateContract('ControlScript', dto);
  return dto;
}

export class PostgresControlScriptRepository implements ControlScriptRepository {
  constructor(private readonly database: RecutDatabase,
    private readonly pinJob?: (tx: Tx, jobId: string, projectId: string) => Promise<void>) {}

  async accept(projectId: string, ownerId: string, key: string) {
    return this.database.transaction(async tx => {
      await lockProject(tx, projectId, ownerId);
      const [existing] = await tx.select().from(jobs).where(and(eq(jobs.projectId, projectId),
        eq(jobs.jobType, jobType), eq(jobs.idempotencyKey, key)));
      if (existing) {
        const ctx = await currentContext(tx, projectId);
        const rebuilt = rebuildSnapshot(existing);
        if (!ctx || !rebuilt
          || contextOf(projectId, rebuilt.snapshot).contextDigest
            !== contextOf(projectId, ctx as ScriptSources).contextDigest) throw new ScriptLifecycleError('IDEMPOTENCY_CONFLICT');
        return { jobId: existing.id };
      }
      const ctx = await resolveContext(tx, projectId);
      const [active] = await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.projectId, projectId),
        eq(jobs.jobType, jobType), sql`${jobs.status} in ('QUEUED', 'RUNNING')`)).limit(1);
      if (active) throw new ScriptLifecycleError('SCRIPT_GENERATION_ACTIVE');
      const id = randomUUID();
      const input = { schemaVersion: 'control-script-v1', taskId: id, projectId, ...ctx };
      validateContract('ControlScriptGenerationInput', input);
      const snapshot = createScriptSnapshot(input);
      const timestamp = new Date();
      await tx.insert(jobs).values({ id, projectId, jobType, targetType: 'creative-angle', targetId: ctx.angle.id,
        status: 'QUEUED', idempotencyKey: key, payload: { input: snapshot.snapshot, inputDigest: snapshot.inputDigest },
        maxAttempts: 3, createdAt: timestamp, updatedAt: timestamp });
      await this.pinJob?.(tx, id, projectId);
      return { jobId: id };
    });
  }

  async getState(projectId: string, ownerId: string): Promise<unknown> {
    return this.database.transaction(async tx => {
      const [owned] = await tx.select({ id: projects.id }).from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.ownerUserId, ownerId)));
      if (!owned) throw new ScriptLifecycleError('NOT_FOUND');
      const ctx = await currentContext(tx, projectId);
      const context = ctx ? contextOf(projectId, ctx as ScriptSources) : undefined;
      const all = await tx.select().from(scripts).where(and(eq(scripts.projectId, projectId), eq(scripts.role, 'control')))
        .orderBy(desc(scripts.versionNo));
      const approved = all.find(row => row.status === 'confirmed'
        && (row.features as Features).context.contextDigest === context?.contextDigest);
      const job = await latestJob(tx, projectId);
      const dto = { projectId, ...(context ? { currentContext: context } : {}),
        ...(all[0] ? { script: await scriptDto(tx, all[0]) } : {}),
        ...(approved ? { approvedScript: await scriptDto(tx, approved) } : {}),
        contextCurrent: Boolean(context && all[0] && (all[0].features as Features).context.contextDigest === context.contextDigest),
        controlledVariantsReady: Boolean(approved), ...(job ? { job: jobDto(job) } : {}) };
      validateContract('ControlScriptState', dto);
      return dto;
    });
  }

  async getVersion(scriptId: string, ownerId: string): Promise<unknown> {
    return this.database.transaction(async tx => {
      const [owned] = await tx.select({ script: scripts }).from(scripts).innerJoin(projects, eq(projects.id, scripts.projectId))
        .where(and(eq(scripts.id, scriptId), eq(scripts.role, 'control'), eq(projects.ownerUserId, ownerId)));
      if (!owned) throw new ScriptLifecycleError('NOT_FOUND');
      return scriptDto(tx, owned.script);
    });
  }

  async getJob(jobId: string, ownerId: string): Promise<unknown | undefined> {
    const [row] = await this.database.select({ job: jobs }).from(jobs).innerJoin(projects, eq(projects.id, jobs.projectId))
      .where(and(eq(jobs.id, jobId), eq(jobs.jobType, jobType), eq(projects.ownerUserId, ownerId)));
    return row ? jobDto(row.job) : undefined;
  }

  async ownsJob(jobId: string, ownerId: string) {
    const [owned] = await this.database.select({ id: jobs.id }).from(jobs).innerJoin(projects, eq(projects.id, jobs.projectId))
      .where(and(eq(jobs.id, jobId), eq(jobs.jobType, jobType), eq(projects.ownerUserId, ownerId)));
    return Boolean(owned);
  }

  async save(scriptId: string, ownerId: string, body: unknown): Promise<unknown> {
    return this.database.transaction(async tx => {
      const state = await mutationState(tx, scriptId, ownerId);
      const decision = decideSave({ ...state, request: body as Dto['UpdateControlScriptRequest'] });
      if (decision.kind === 'noop') return state.script;
      const timestamp = new Date();
      const features: Features = { ...state.features, revision: decision.kind === 'update' ? state.features.revision + 1 : 1,
        userEdited: true, updatedAt: timestamp.toISOString(), title: decision.content.title };
      let updated: ScriptRow;
      if (decision.kind === 'update') {
        await tx.delete(scriptScenes).where(eq(scriptScenes.scriptId, scriptId));
        [updated] = await tx.update(scripts).set({ features }).where(eq(scripts.id, scriptId)).returning();
      } else {
        [updated] = await tx.insert(scripts).values({ id: randomUUID(), projectId: state.row.projectId,
          versionNo: state.latestVersion + 1, role: 'control', status: 'draft', parentScriptId: scriptId,
          angleId: state.row.angleId, aiRunId: state.row.aiRunId, language: state.row.language,
          features, createdAt: timestamp }).returning();
      }
      await insertEditedScenes(tx, updated.id, decision.content.scenes, timestamp);
      return scriptDto(tx, updated);
    });
  }

  async confirm(scriptId: string, ownerId: string, body: unknown): Promise<unknown> {
    return this.database.transaction(async tx => {
      const state = await mutationState(tx, scriptId, ownerId);
      const decision = decideConfirm({ ...state, expectedRevision: (body as Dto['ConfirmControlScriptRequest']).expectedRevision });
      if (decision === 'noop') return state.script;
      const timestamp = new Date();
      await tx.update(scripts).set({ status: 'superseded' })
        .where(and(eq(scripts.projectId, state.row.projectId), eq(scripts.status, 'confirmed')));
      const [updated] = await tx.update(scripts).set({ status: 'confirmed', confirmedBy: ownerId, confirmedAt: timestamp,
        features: { ...state.features, updatedAt: timestamp.toISOString() } }).where(eq(scripts.id, scriptId)).returning();
      return scriptDto(tx, updated);
    });
  }

  async claim() {
    return this.database.transaction(async tx => {
      // Discover without a row lock so every write can take the project lock first.
      const [candidate] = await tx.select({ id: jobs.id, projectId: jobs.projectId }).from(jobs)
        .where(and(eq(jobs.jobType, jobType), eq(jobs.status, 'QUEUED')))
        .orderBy(asc(jobs.createdAt), asc(jobs.id)).limit(1);
      if (!candidate) return undefined;
      await lockProject(tx, candidate.projectId);
      const [row] = await tx.select().from(jobs).where(and(eq(jobs.id, candidate.id), eq(jobs.status, 'QUEUED')))
        .for('update', { skipLocked: true });
      if (!row) return undefined;
      const timestamp = new Date();
      const [updated] = await tx.update(jobs).set({ status: 'RUNNING', attempt: row.attempt + 1,
        stage: 'GENERATING', startedAt: timestamp, updatedAt: timestamp }).where(eq(jobs.id, row.id)).returning();
      const snapshot = rebuildSnapshot(updated);
      if (!snapshot) await rejectCorruptInput(tx, updated);
      return { job: claimedJob(updated), snapshot };
    });
  }

  async beginRun(job: ScriptJob, snapshot: ScriptSnapshot, descriptor: ScriptProviderDescriptor, timeoutMs: number) {
    return this.database.transaction(async tx => {
      await lockProject(tx, job.projectId);
      const [current] = await tx.select().from(jobs).where(eq(jobs.id, job.id)).for('update');
      if (current?.status !== 'RUNNING' || current.attempt !== job.attempt) return undefined;
      const id = randomUUID();
      await tx.insert(aiRuns).values({ id, projectId: job.projectId, jobId: job.id,
        capability: 'control-script-generation', provider: descriptor.provider, model: descriptor.model,
        modelVersion: descriptor.modelVersion, promptVersion: descriptor.promptVersion,
        inputSnapshot: snapshot.snapshot as unknown as Record<string, unknown>,
        config: { configurationVersion: descriptor.configurationVersion, simulated: descriptor.simulated,
          attempt: job.attempt, timeoutMs }, status: 'running', createdAt: new Date() });
      return id;
    });
  }

  async complete(job: ScriptJob, runId: string, result: ScriptResult, latencyMs: number) {
    await this.database.transaction(async tx => {
      await lockProject(tx, job.projectId);
      const [current] = await tx.select().from(jobs).where(eq(jobs.id, job.id)).for('update');
      if (current?.status !== 'RUNNING' || current.attempt !== job.attempt) return;
      const [run] = await tx.select().from(aiRuns).where(and(eq(aiRuns.id, runId), eq(aiRuns.jobId, job.id))).for('update');
      if (run?.status !== 'running' || run.config?.attempt !== job.attempt) return;
      const rebuilt = rebuildSnapshot(current);
      if (!rebuilt || createScriptSnapshot(run.inputSnapshot).inputDigest !== rebuilt.inputDigest) {
        await rejectCorruptInput(tx, current);
        return;
      }
      const ctx = await currentContext(tx, job.projectId);
      const context = contextOf(job.projectId, rebuilt.snapshot);
      if (!ctx || contextOf(job.projectId, ctx as ScriptSources).contextDigest !== context.contextDigest) {
        await failLocked(tx, job, runId, 'SCRIPT_CONTEXT_STALE', false, latencyMs);
        return;
      }
      const [latest] = await tx.select().from(scripts).where(eq(scripts.projectId, job.projectId))
        .orderBy(desc(scripts.versionNo)).limit(1);
      const id = randomUUID(), timestamp = new Date(), version = (latest?.versionNo ?? 0) + 1;
      await tx.update(scripts).set({ status: 'superseded' }).where(and(eq(scripts.projectId, job.projectId), eq(scripts.status, 'draft')));
      await tx.insert(scripts).values({ id, projectId: job.projectId, angleId: rebuilt.snapshot.angle.id,
        parentScriptId: latest?.id ?? null, versionNo: version, role: 'control', status: 'draft',
        language: result.content.language, aiRunId: runId, createdAt: timestamp,
        features: { schemaVersion: 'control-script-v1', revision: 1, userEdited: false,
          updatedAt: timestamp.toISOString(), jobId: job.id, context, title: result.content.title,
          durationSeconds: result.content.durationSeconds, cta: result.content.cta } satisfies Features });
      await tx.insert(scriptScenes).values(result.content.scenes.map(scene => ({
        id: randomUUID(), scriptId: id, sortOrder: scene.order, startMs: toMilliseconds(scene.startSeconds),
        endMs: toMilliseconds(scene.endSeconds), functionalRole: scene.functionalRole,
        voiceOver: scene.voiceOver, textOverlay: scene.onScreenText, visualDirection: scene.visualDirection,
        productState: scene.productDirection, metadata: { logicalId: scene.id, isCTA: scene.isCTA,
          evidence: scene.evidence, ...(scene.cameraDirection ? { cameraDirection: scene.cameraDirection } : {}) }, createdAt: timestamp,
      })));
      await tx.update(aiRuns).set({ status: 'succeeded', outputSnapshot: result as unknown as Record<string, unknown>,
        latencyMs, completedAt: timestamp }).where(eq(aiRuns.id, runId));
      await tx.update(jobs).set({ status: 'SUCCEEDED', stage: null, result: { kind: 'CONTROL_SCRIPT', id, version },
        completedAt: timestamp, updatedAt: timestamp }).where(eq(jobs.id, job.id));
    });
  }

  async fail(job: ScriptJob, runId: string | undefined, code: string, retryable: boolean,
    latencyMs: number | null, diagnostic?: ScriptFailureDiagnostic) {
    await this.database.transaction(async tx => {
      await lockProject(tx, job.projectId);
      await tx.select({ id: jobs.id }).from(jobs).where(eq(jobs.id, job.id)).for('update');
      await failLocked(tx, job, runId, code, retryable, latencyMs, diagnostic);
    });
  }

  async recover() {
    const interrupted = await this.database.select({ id: jobs.id, projectId: jobs.projectId }).from(jobs)
      .where(and(eq(jobs.jobType, jobType), eq(jobs.status, 'RUNNING'))).orderBy(asc(jobs.createdAt), asc(jobs.id));
    let count = 0;
    for (const candidate of interrupted) count += await this.database.transaction(async tx => {
      await lockProject(tx, candidate.projectId);
      const [row] = await tx.select().from(jobs).where(eq(jobs.id, candidate.id)).for('update');
      if (row?.status !== 'RUNNING') return 0;
      await tx.update(aiRuns).set({ status: 'failed', errorCode: 'WORKER_INTERRUPTED', latencyMs: null, completedAt: new Date() })
        .where(and(eq(aiRuns.jobId, row.id), eq(aiRuns.status, 'running')));
      await failLocked(tx, claimedJob(row), undefined, 'WORKER_INTERRUPTED', true, null);
      return 1;
    });
    return count;
  }

  async changeJob(jobId: string, ownerId: string, operation: 'retry' | 'cancel') {
    const [owned] = await this.database.select({ projectId: jobs.projectId }).from(jobs)
      .innerJoin(projects, eq(projects.id, jobs.projectId))
      .where(and(eq(jobs.id, jobId), eq(jobs.jobType, jobType), eq(projects.ownerUserId, ownerId)));
    if (!owned) return undefined;
    return this.database.transaction(async tx => {
      await lockProject(tx, owned.projectId, ownerId);
      const [current] = await tx.select().from(jobs).where(eq(jobs.id, jobId)).for('update');
      if (!current) throw new ScriptLifecycleError('NOT_FOUND');
      const rebuilt = operation === 'retry' ? rebuildSnapshot(current) : undefined;
      if (operation === 'retry' && !rebuilt) return jobDto(await rejectCorruptInput(tx, current));
      const ctx = operation === 'retry' && current.status === 'FAILED_RETRYABLE'
        ? await currentContext(tx, current.projectId) : undefined;
      const decision = decideJobChange({ status: current.status, attempt: current.attempt,
        maxAttempts: current.maxAttempts, operation,
        contextCurrent: Boolean(ctx && rebuilt && contextOf(current.projectId, ctx as ScriptSources).contextDigest
          === contextOf(current.projectId, rebuilt.snapshot).contextDigest),
        isLatest: operation === 'retry' ? (await latestJob(tx, current.projectId))?.id === current.id : false });
      if (decision === 'unchanged') return jobDto(current);
      const timestamp = new Date();
      const retryAt = retryDeadline(current);
      if (decision === 'requeue' && retryAt && Date.parse(retryAt) > timestamp.getTime()) return jobDto(current);
      const [updated] = await tx.update(jobs).set({ status: decision === 'cancel' ? 'CANCELLED' : 'QUEUED',
        ...(retryAt ? { payload: sql`${jobs.payload} - 'retryAt'` } : {}),
        stage: null, errorCode: null, errorMessage: null, completedAt: decision === 'cancel' ? timestamp : null,
        updatedAt: timestamp }).where(eq(jobs.id, current.id)).returning();
      return jobDto(updated);
    });
  }
}
