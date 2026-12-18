import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, or, sql } from 'drizzle-orm';
import { validateContract } from '../../../../contracts/runtime';
import type { RecutDatabase } from '../database/client';
import { aiRuns, creativeAngles, creativeSetupVersions, jobs, productProfileVersions, products, projects } from '../database/schema';
import { CreativeAngleStateError, type AngleDto, type AngleInput, type AngleJob, type AngleOutput, type CreativeAngleRepository } from '../../modules/creative-angle/repository';
import { profileRecord } from './postgresProductProfileRepository';
import { creativeSetupRecord } from './postgresCreativeSetupRepository';
import type { ProductIntelligenceProvider } from '../../integrations/ai/product-intelligence';

type Tx = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
type JobRow = typeof jobs.$inferSelect;
const jobType = 'CREATIVE_ANGLE';

function angleJob(row: JobRow): AngleJob {
  const input = row.payload?.input as AngleInput;
  validateContract('CreativeAngleGenerationInput', input);
  const snapshot: AngleDto['Job'] = {
    id: row.id, projectId: row.projectId, state: row.status as AngleDto['Job']['state'],
    attempt: row.attempt, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
    ...(row.status === 'RUNNING' ? { stage: 'PLANNING' as const } : {}),
    ...(row.result ? { result: row.result as AngleDto['Job']['result'] } : {}),
    ...(row.errorCode ? { error: { code: row.errorCode, message: 'Creative Angle generation could not complete.',
      details: {}, requestId: `job_${row.id}`, retryable: row.status === 'FAILED_RETRYABLE' } } : {}),
  };
  validateContract('Job', snapshot);
  return { snapshot, input, batch: Number(row.payload?.batch), maxAttempts: row.maxAttempts };
}

async function lockProject(tx: Tx, projectId: string, ownerId?: string) {
  const [row] = await tx.select().from(projects)
    .where(and(eq(projects.id, projectId), ...(ownerId ? [eq(projects.ownerUserId, ownerId)] : []))).for('update');
  if (!row) throw new CreativeAngleStateError('NOT_FOUND');
  return row;
}

async function assertOwnedProject(tx: Tx, projectId: string, ownerId: string) {
  const [row] = await tx.select({ id: projects.id }).from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.ownerUserId, ownerId))).limit(1);
  if (!row) throw new CreativeAngleStateError('NOT_FOUND');
}

async function context(tx: Tx, projectId: string) {
  const [profile] = await tx.select({ row: productProfileVersions }).from(productProfileVersions)
    .innerJoin(products, eq(products.id, productProfileVersions.productId))
    .where(eq(products.projectId, projectId)).orderBy(desc(productProfileVersions.versionNo)).limit(1);
  if (!profile || profile.row.status !== 'approved') throw new CreativeAngleStateError('PROFILE_NOT_CONFIRMED');
  const [setup] = await tx.select().from(creativeSetupVersions).where(eq(creativeSetupVersions.projectId, projectId))
    .orderBy(desc(creativeSetupVersions.versionNo)).limit(1);
  if (!setup || setup.status !== 'approved') throw new CreativeAngleStateError('CREATIVE_SETUP_NOT_CONFIRMED');
  return { profile: profileRecord(profile.row, projectId), setup: creativeSetupRecord(setup) };
}

async function latestJob(tx: Tx, projectId: string) {
  const [row] = await tx.select().from(jobs).where(and(eq(jobs.projectId, projectId), eq(jobs.jobType, jobType)))
    .orderBy(desc(sql`(${jobs.payload}->>'batch')::int`)).limit(1);
  return row;
}
const matches = (input: AngleInput, ctx: Awaited<ReturnType<typeof context>>) =>
  input.profile.id === ctx.profile.id && input.setup.id === ctx.setup.id;

export async function mapAngles(tx: Tx, projectId: string, activeJobId?: string | null) {
  const filter = activeJobId === undefined
    ? eq(creativeAngles.projectId, projectId)
    : activeJobId === null
      ? and(eq(creativeAngles.projectId, projectId), eq(creativeAngles.status, 'selected'))
      : and(eq(creativeAngles.projectId, projectId), or(eq(creativeAngles.status, 'selected'), eq(aiRuns.jobId, activeJobId)));
  const rows = await tx.select({ angle: creativeAngles, run: aiRuns }).from(creativeAngles)
    .innerJoin(aiRuns, eq(aiRuns.id, creativeAngles.aiRunId))
    .where(filter).orderBy(desc(creativeAngles.batchNo), asc(creativeAngles.rankNo));
  return rows.map(({ angle, run }): AngleDto['CreativeAngle'] => {
    const input = run.inputSnapshot as AngleInput;
    const output = run.outputSnapshot as AngleOutput;
    validateContract('CreativeAngleGenerationInput', input);
    validateContract('CreativeAngleGenerationResult', output);
    const dto: AngleDto['CreativeAngle'] = {
      id: angle.id, projectId, profileId: input.profile.id, setupId: input.setup.id, generationId: input.taskId,
      batch: angle.batchNo!, position: angle.rankNo!, status: angle.status as AngleDto['CreativeAngle']['status'],
      candidate: output.candidates[angle.rankNo! - 1], provenance: output.provenance,
      ...(angle.selectedAt ? { confirmedAt: angle.selectedAt.toISOString() } : {}),
    };
    validateContract('CreativeAngle', dto);
    return dto;
  });
}

export class PostgresCreativeAngleRepository implements CreativeAngleRepository {
  constructor(private readonly database: RecutDatabase,
    private readonly scriptWorkActive: (tx: Tx, projectId: string) => Promise<boolean> = async () => false,
    private readonly pinJob?: (tx: Tx, jobId: string, projectId: string) => Promise<void>) {}

  async getState(projectId: string, ownerId: string): Promise<AngleDto['CreativeAngleState']> {
    return this.database.transaction(async tx => {
      await assertOwnedProject(tx, projectId, ownerId);
      const ctx = await context(tx, projectId);
      const row = await latestJob(tx, projectId);
      const job = row ? angleJob(row) : undefined;
      const all = await mapAngles(tx, projectId, row?.id ?? null);
      const candidates = job ? all.filter(a => a.generationId === job.snapshot.id) : [];
      const contextCurrent = Boolean(job && matches(job.input, ctx));
      return { projectId, ...ctx, candidates, history: all.filter(a => a.status === 'selected' && a.generationId !== job?.snapshot.id),
        ...(job ? { job: job.snapshot } : {}), contextCurrent,
        controlScriptReady: Boolean(contextCurrent && job?.snapshot.state === 'SUCCEEDED' && candidates.some(a => a.status === 'selected')) };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  async start(projectId: string, ownerId: string, key: string): Promise<AngleJob> {
    return this.database.transaction(async tx => {
      await lockProject(tx, projectId, ownerId);
      const [sameKey] = await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.projectId, projectId),
        eq(jobs.jobType, jobType), eq(jobs.idempotencyKey, key)));
      if (!sameKey && await this.scriptWorkActive(tx, projectId)) throw new CreativeAngleStateError('SCRIPT_GENERATION_ACTIVE');
      const ctx = await context(tx, projectId);
      const [existing] = await tx.select().from(jobs).where(and(eq(jobs.projectId, projectId), eq(jobs.jobType, jobType), eq(jobs.idempotencyKey, key)));
      if (existing) {
        const replay = angleJob(existing);
        if (!matches(replay.input, ctx)) throw new CreativeAngleStateError('IDEMPOTENCY_CONFLICT');
        return replay;
      }
      const latest = await latestJob(tx, projectId);
      if (latest && ['QUEUED', 'RUNNING', 'FAILED_RETRYABLE'].includes(latest.status)) {
        const pending = angleJob(latest);
        if (matches(pending.input, ctx)) throw new CreativeAngleStateError('ANGLE_GENERATION_ACTIVE');
        throw new CreativeAngleStateError('ANGLE_CONTEXT_STALE');
      }
      const id = randomUUID();
      const input: AngleInput = { taskId: id, projectId, profile: { id: ctx.profile.id, version: ctx.profile.version, facts: ctx.profile.facts }, setup: ctx.setup };
      validateContract('CreativeAngleGenerationInput', input);
      const batch = latest ? angleJob(latest).batch + 1 : 1;
      const timestamp = new Date();
      const [row] = await tx.insert(jobs).values({ id, projectId, jobType, targetType: 'creative-setup',
        targetId: ctx.setup.id, status: 'QUEUED', idempotencyKey: key, payload: { input, batch },
        maxAttempts: 3, createdAt: timestamp, updatedAt: timestamp }).returning();
      await this.pinJob?.(tx, id, projectId);
      await tx.update(projects).set({ status: 'SETUP_READY', currentStage: '4', updatedAt: timestamp }).where(eq(projects.id, projectId));
      return angleJob(row);
    });
  }

  async confirm(angleId: string, ownerId: string): Promise<AngleDto['CreativeAngle']> {
    const [owned] = await this.database.select({ projectId: creativeAngles.projectId }).from(creativeAngles)
      .innerJoin(projects, eq(projects.id, creativeAngles.projectId))
      .where(and(eq(creativeAngles.id, angleId), eq(projects.ownerUserId, ownerId)));
    if (!owned) throw new CreativeAngleStateError('NOT_FOUND');
    return this.database.transaction(async tx => {
      await lockProject(tx, owned.projectId, ownerId);
      const [currentAngle] = await tx.select({ status: creativeAngles.status }).from(creativeAngles).where(eq(creativeAngles.id, angleId));
      if (currentAngle?.status !== 'selected' && await this.scriptWorkActive(tx, owned.projectId))
        throw new CreativeAngleStateError('SCRIPT_GENERATION_ACTIVE');
      const ctx = await context(tx, owned.projectId);
      const row = await latestJob(tx, owned.projectId);
      if (!row || row.status !== 'SUCCEEDED') throw new CreativeAngleStateError('ANGLE_NOT_CONFIRMABLE');
      const job = angleJob(row);
      if (!matches(job.input, ctx)) throw new CreativeAngleStateError('ANGLE_CONTEXT_STALE');
      const active = (await mapAngles(tx, owned.projectId, row.id)).filter(a => a.generationId === row.id);
      const chosen = active.find(a => a.id === angleId);
      if (!chosen || active.length !== 3 || chosen.status === 'rejected') throw new CreativeAngleStateError('ANGLE_NOT_CONFIRMABLE');
      if (chosen.status === 'selected') return chosen;
      if (active.some(a => a.status === 'selected')) throw new CreativeAngleStateError('ANGLE_NOT_CONFIRMABLE');
      const timestamp = new Date();
      await tx.update(creativeAngles).set({ status: 'rejected' })
        .where(and(eq(creativeAngles.projectId, owned.projectId), eq(creativeAngles.batchNo, job.batch)));
      await tx.update(creativeAngles).set({ status: 'selected', selectedBy: ownerId, selectedAt: timestamp }).where(eq(creativeAngles.id, angleId));
      await tx.update(projects).set({ status: 'ANGLE_SELECTED', currentStage: '4', updatedAt: timestamp }).where(eq(projects.id, owned.projectId));
      return { ...chosen, status: 'selected', confirmedAt: timestamp.toISOString() };
    });
  }

  async getJob(jobId: string, ownerId: string): Promise<AngleJob | undefined> {
    const [row] = await this.database.select({ job: jobs }).from(jobs).innerJoin(projects, eq(projects.id, jobs.projectId))
      .where(and(eq(jobs.id, jobId), eq(jobs.jobType, jobType), eq(projects.ownerUserId, ownerId)));
    return row ? angleJob(row.job) : undefined;
  }

  async changeJob(jobId: string, ownerId: string, operation: 'retry' | 'cancel') {
    const owned = await this.getJob(jobId, ownerId);
    if (!owned) return undefined;
    return this.database.transaction(async tx => {
      await lockProject(tx, owned.snapshot.projectId, ownerId);
      const [current] = await tx.select().from(jobs).where(eq(jobs.id, jobId)).for('update');
      if (operation === 'cancel') {
        if (current.status === 'CANCELLED') return angleJob(current);
        if (!['QUEUED', 'FAILED_RETRYABLE'].includes(current.status)) throw new CreativeAngleStateError('JOB_NOT_CANCELLABLE');
      } else {
        if (['QUEUED', 'RUNNING', 'SUCCEEDED'].includes(current.status)) return angleJob(current);
        if (current.status !== 'FAILED_RETRYABLE' || current.attempt >= current.maxAttempts) throw new CreativeAngleStateError('JOB_NOT_RETRYABLE');
        const ctx = await context(tx, current.projectId);
        if (!matches(angleJob(current).input, ctx) || (await latestJob(tx, current.projectId))?.id !== current.id) throw new CreativeAngleStateError('ANGLE_CONTEXT_STALE');
      }
      const [updated] = await tx.update(jobs).set({ status: operation === 'cancel' ? 'CANCELLED' : 'QUEUED',
        stage: null, errorCode: null, errorMessage: null, completedAt: operation === 'cancel' ? new Date() : null, updatedAt: new Date() })
        .where(eq(jobs.id, jobId)).returning();
      return angleJob(updated);
    });
  }

  async claim() {
    return this.database.transaction(async tx => {
      const [row] = await tx.select().from(jobs).where(and(eq(jobs.jobType, jobType), eq(jobs.status, 'QUEUED')))
        .orderBy(asc(jobs.createdAt)).limit(1).for('update', { skipLocked: true });
      if (!row) return undefined;
      const [updated] = await tx.update(jobs).set({ status: 'RUNNING', stage: 'PLANNING', attempt: row.attempt + 1,
        startedAt: new Date(), updatedAt: new Date() }).where(eq(jobs.id, row.id)).returning();
      return angleJob(updated);
    });
  }

  async recover() {
    return this.database.transaction(async tx => {
      const interrupted = await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.jobType, jobType), eq(jobs.status, 'RUNNING'))).for('update');
      for (const { id } of interrupted) {
        await tx.update(aiRuns).set({ status: 'failed', errorCode: 'WORKER_INTERRUPTED', completedAt: new Date() })
          .where(and(eq(aiRuns.jobId, id), eq(aiRuns.status, 'running')));
        await tx.update(jobs).set({ status: sql`case when ${jobs.attempt} >= ${jobs.maxAttempts} then 'FAILED_FINAL' else 'FAILED_RETRYABLE' end`,
          stage: null, errorCode: 'WORKER_INTERRUPTED', errorMessage: 'Worker interrupted.', updatedAt: new Date(),
          completedAt: sql`case when ${jobs.attempt} >= ${jobs.maxAttempts} then now() else null end` }).where(eq(jobs.id, id));
      }
      return interrupted.length;
    });
  }

  async beginRun(job: AngleJob, descriptor: ProductIntelligenceProvider['descriptor']) {
    const id = randomUUID();
    await this.database.insert(aiRuns).values({ id, projectId: job.input.projectId, jobId: job.snapshot.id,
      capability: 'creative-angle-generation', provider: descriptor.provider, model: descriptor.model,
      modelVersion: descriptor.modelVersion, promptVersion: descriptor.promptVersion,
      inputSnapshot: job.input as Record<string, unknown>, config: { configurationVersion: descriptor.configurationVersion,
        simulated: descriptor.simulated, inputContract: 'CreativeAngleGenerationInput', outputContract: 'CreativeAngleGenerationResult' },
      status: 'running', createdAt: new Date() });
    return id;
  }

  async complete(job: AngleJob, runId: string, output: AngleOutput, latencyMs: number) {
    validateContract('CreativeAngleGenerationResult', output);
    await this.database.transaction(async tx => {
      await lockProject(tx, job.input.projectId);
      const [current] = await tx.select().from(jobs).where(eq(jobs.id, job.snapshot.id)).for('update');
      if (current?.status === 'SUCCEEDED') return;
      if (current?.status !== 'RUNNING' || current.attempt !== job.snapshot.attempt) throw new CreativeAngleStateError('JOB_NOT_RUNNING');
      const [run] = await tx.select().from(aiRuns).where(and(eq(aiRuns.id, runId), eq(aiRuns.jobId, current.id),
        eq(aiRuns.projectId, current.projectId), eq(aiRuns.status, 'running'))).for('update');
      if (!run || output.taskId !== current.id) throw new CreativeAngleStateError('JOB_NOT_RUNNING');
      if ((await latestJob(tx, job.input.projectId))?.id !== current.id || !matches(job.input, await context(tx, job.input.projectId))) throw new CreativeAngleStateError('ANGLE_CONTEXT_STALE');
      const timestamp = new Date();
      const values = output.candidates.map((c, index) => ({ id: randomUUID(), projectId: job.input.projectId,
        setupVersionId: job.input.setup.id, batchNo: job.batch, rankNo: index + 1,
        name: c.title, description: c.corePromise, rationale: c.whyFits, status: 'candidate', aiRunId: runId, createdAt: timestamp }));
      await tx.insert(creativeAngles).values(values);
      await tx.update(aiRuns).set({ status: 'succeeded', outputSnapshot: output as Record<string, unknown>,
        latencyMs, completedAt: timestamp }).where(and(eq(aiRuns.id, runId), eq(aiRuns.jobId, current.id)));
      await tx.update(jobs).set({ status: 'SUCCEEDED', stage: null, result: { kind: 'CREATIVE_ANGLE_SET', id: values[0].id, version: job.batch },
        completedAt: timestamp, updatedAt: timestamp }).where(eq(jobs.id, current.id));
    });
  }

  async fail(job: AngleJob, runId: string | undefined, code: string, retryable: boolean, latencyMs: number,
    diagnostic?: { category: string; issues?: Array<{ dimension: string; path: string }> }) {
    await this.database.transaction(async tx => {
      if (runId) {
        const configUpdate = diagnostic
          ? { config: sql`coalesce(${aiRuns.config}, '{}'::jsonb) || ${JSON.stringify({ failureDiagnostic: diagnostic })}::jsonb` }
          : {};
        await tx.update(aiRuns).set({ status: 'failed', errorCode: code, latencyMs, completedAt: new Date(), ...configUpdate })
          .where(and(eq(aiRuns.id, runId), eq(aiRuns.status, 'running')));
      }
      const final = !retryable || job.snapshot.attempt >= job.maxAttempts;
      await tx.update(jobs).set({ status: final ? 'FAILED_FINAL' : 'FAILED_RETRYABLE', stage: null,
        errorCode: code, errorMessage: 'Creative Angle generation could not complete.', updatedAt: new Date(), completedAt: final ? new Date() : null })
        .where(and(eq(jobs.id, job.snapshot.id), eq(jobs.status, 'RUNNING'), eq(jobs.attempt, job.snapshot.attempt)));
    });
  }
}
