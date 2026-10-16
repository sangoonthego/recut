import { randomUUID } from 'node:crypto';
import { and, desc, eq, max, sql } from 'drizzle-orm';
import type {
  AppendProductProfileInput,
  CreateAiRunInput,
  CreateJobInput,
  CreateProductInput,
  CreateProjectInput,
  CreateUserInput,
  FoundationRepository,
  JobStatus,
  JobStatusChanges,
  JsonObject,
  ReplayResult,
} from '../../modules/foundation/repository';
import { PersistenceConflictError } from '../../modules/foundation/repository';
import { AppError } from '../errors';
import type { RecutDatabase } from '../database/client';
import { aiRuns, jobs, productProfileVersions, products, projects, users } from '../database/schema';

type Transaction = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
type Executor = RecutDatabase | Transaction;
const now = () => new Date();

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonical(entry)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function sameJson(left: unknown, right: unknown): boolean {
  return canonical(left) === canonical(right);
}

function assertIdempotencyKey(key: string): void {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(key)) {
    throw new Error('Idempotency key must contain 1-128 letters, digits, underscores, or hyphens.');
  }
}

export class PostgresFoundationRepository implements FoundationRepository {
  constructor(private readonly database: Executor) {}

  async withTransaction<T>(work: (repository: FoundationRepository) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => work(new PostgresFoundationRepository(transaction)));
  }

  async createUser(input: CreateUserInput) {
    const createdAt = now();
    const [row] = await this.database.insert(users).values({
      id: input.id ?? randomUUID(),
      email: input.email,
      fullName: input.fullName,
      role: input.role ?? 'marketer',
      status: 'active',
      createdAt,
      updatedAt: createdAt,
    }).returning();
    return row;
  }

  async findUser(userId: string) {
    const [row] = await this.database.select().from(users).where(eq(users.id, userId)).limit(1);
    return row;
  }

  async findOrProvisionUser(principal: { subject: string; issuerEmail?: string }): Promise<typeof users.$inferSelect> {
    const [existing] = await this.database.select().from(users).where(eq(users.id, principal.subject)).limit(1);
    if (existing) {
      if (existing.status === 'disabled') {
        throw new AppError(401, 'UNAUTHORIZED', 'Account is disabled.');
      }
      return existing;
    }

    const email = principal.issuerEmail ?? `${principal.subject}@placeholder.recut.invalid`;
    const createdAt = now();

    try {
      await this.database.insert(users).values({
        id: principal.subject,
        email,
        role: 'marketer',
        status: 'active',
        createdAt,
        updatedAt: createdAt,
      }).onConflictDoNothing({ target: users.id });
    } catch (error: unknown) {
      const err = error as Record<string, unknown> | null;
      const cause = (err?.cause && typeof err.cause === 'object') ? (err.cause as Record<string, unknown>) : undefined;
      const pgCode = (typeof cause?.code === 'string' ? cause.code : undefined) ?? (typeof err?.code === 'string' ? err.code : undefined);
      const pgConstraint = (typeof cause?.constraint === 'string' ? cause.constraint : undefined) ?? (typeof err?.constraint === 'string' ? err.constraint : undefined);
      const pgDetail = typeof cause?.detail === 'string' ? cause.detail : '';
      const errMsg = typeof err?.message === 'string' ? err.message : '';
      const causeMsg = typeof cause?.message === 'string' ? cause.message : '';

      if (
        pgCode === '23505' &&
        (pgConstraint === 'users_email_unique' ||
         pgDetail.includes('email') ||
         errMsg.includes('users_email_unique') ||
         causeMsg.includes('users_email_unique'))
      ) {
        throw new AppError(409, 'IDENTITY_COLLISION', 'The email associated with this identity is already registered to a different account.');
      }
      throw error;
    }

    const [user] = await this.database.select().from(users).where(eq(users.id, principal.subject)).limit(1);
    if (!user) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Failed to retrieve provisioned user.');
    }
    if (user.status === 'disabled') {
      throw new AppError(401, 'UNAUTHORIZED', 'Account is disabled.');
    }
    return user;
  }

  async createProject(input: CreateProjectInput): Promise<ReplayResult<typeof projects.$inferSelect>> {
    assertIdempotencyKey(input.idempotencyKey);
    const createdAt = now();
    const [created] = await this.database.insert(projects).values({
      id: input.id ?? randomUUID(),
      ownerUserId: input.ownerUserId,
      idempotencyKey: input.idempotencyKey,
      title: input.title,
      description: input.description,
      status: 'DRAFT',
      currentStage: '1',
      createdAt,
      updatedAt: createdAt,
    }).onConflictDoNothing({ target: [projects.ownerUserId, projects.idempotencyKey] }).returning();
    if (created) return { value: created, replayed: false };
    const [existing] = await this.database.select().from(projects).where(and(
      eq(projects.ownerUserId, input.ownerUserId),
      eq(projects.idempotencyKey, input.idempotencyKey),
    )).limit(1);
    if (!existing || existing.title !== input.title || (existing.description ?? undefined) !== input.description) {
      throw new PersistenceConflictError();
    }
    return { value: existing, replayed: true };
  }

  async findOwnedProject(projectId: string, ownerUserId: string) {
    const [row] = await this.database.select().from(projects).where(and(
      eq(projects.id, projectId), eq(projects.ownerUserId, ownerUserId),
    )).limit(1);
    return row;
  }

  async updateProjectWorkflow(projectId: string, status: string, currentStage: string) {
    const [row] = await this.database.update(projects).set({ status, currentStage, updatedAt: now() })
      .where(eq(projects.id, projectId)).returning();
    return row;
  }

  async createProduct(input: CreateProductInput): Promise<ReplayResult<typeof products.$inferSelect>> {
    const createdAt = now();
    const [created] = await this.database.insert(products).values({
      id: input.id ?? randomUUID(), projectId: input.projectId, name: input.name,
      brand: input.brand, category: input.category, createdAt, updatedAt: createdAt,
    }).onConflictDoNothing({ target: products.projectId }).returning();
    if (created) return { value: created, replayed: false };
    const existing = await this.getProductByProject(input.projectId);
    if (!existing || (existing.name ?? undefined) !== input.name || (existing.brand ?? undefined) !== input.brand
      || (existing.category ?? undefined) !== input.category) {
      throw new PersistenceConflictError('Project already has a different product.');
    }
    return { value: existing, replayed: true };
  }

  async getProductByProject(projectId: string) {
    const [row] = await this.database.select().from(products).where(eq(products.projectId, projectId)).limit(1);
    return row;
  }

  async appendProductProfile(input: AppendProductProfileInput) {
    return this.database.transaction(async (transaction) => {
      await transaction.execute(sql`select id from ${products} where ${products.id} = ${input.productId} for update`);
      const [version] = await transaction.select({ value: max(productProfileVersions.versionNo) })
        .from(productProfileVersions).where(eq(productProfileVersions.productId, input.productId));
      const [created] = await transaction.insert(productProfileVersions).values({
        id: input.id ?? randomUUID(), productId: input.productId,
        versionNo: (version?.value ?? 0) + 1, status: input.status ?? 'draft',
        name: input.name, brand: input.brand, category: input.category,
        description: input.description, benefits: input.benefits, usps: input.usps,
        ingredients: input.ingredients, claims: input.claims,
        targetAudience: input.targetAudience, missingFields: input.missingFields,
        sourceTrace: input.sourceTrace, aiRunId: input.aiRunId, createdAt: now(),
      }).returning();
      return created;
    });
  }

  async approveProductProfile(profileId: string, confirmedBy: string) {
    return this.database.transaction(async (transaction) => {
      const locked = await transaction.execute<{ product_id: string }>(
        sql`select product_id from ${productProfileVersions} where ${productProfileVersions.id} = ${profileId} for update`,
      );
      const productId = locked.rows[0]?.product_id;
      if (!productId) return undefined;
      await transaction.update(productProfileVersions).set({ status: 'superseded' }).where(and(
        eq(productProfileVersions.productId, productId), eq(productProfileVersions.status, 'approved'),
      ));
      const [approved] = await transaction.update(productProfileVersions).set({
        status: 'approved', confirmedBy, confirmedAt: now(),
      }).where(eq(productProfileVersions.id, profileId)).returning();
      return approved;
    });
  }

  async getLatestProductProfile(productId: string) {
    const [row] = await this.database.select().from(productProfileVersions)
      .where(eq(productProfileVersions.productId, productId))
      .orderBy(desc(productProfileVersions.versionNo)).limit(1);
    return row;
  }

  async getApprovedProductProfile(productId: string) {
    const [row] = await this.database.select().from(productProfileVersions).where(and(
      eq(productProfileVersions.productId, productId), eq(productProfileVersions.status, 'approved'),
    )).orderBy(desc(productProfileVersions.versionNo)).limit(1);
    return row;
  }

  async createJob(input: CreateJobInput): Promise<ReplayResult<typeof jobs.$inferSelect>> {
    assertIdempotencyKey(input.idempotencyKey);
    const createdAt = now();
    const [created] = await this.database.insert(jobs).values({
      id: input.id ?? randomUUID(), projectId: input.projectId, jobType: input.jobType,
      targetType: input.targetType, targetId: input.targetId, status: 'QUEUED',
      stage: input.stage, idempotencyKey: input.idempotencyKey, payload: input.payload,
      maxAttempts: input.maxAttempts ?? 3, createdAt, updatedAt: createdAt,
    }).onConflictDoNothing({ target: [jobs.projectId, jobs.jobType, jobs.idempotencyKey] }).returning();
    if (created) return { value: created, replayed: false };
    const [existing] = await this.database.select().from(jobs).where(and(
      eq(jobs.projectId, input.projectId), eq(jobs.jobType, input.jobType),
      eq(jobs.idempotencyKey, input.idempotencyKey),
    )).limit(1);
    if (!existing || !sameJson(existing.payload, input.payload) || existing.targetType !== (input.targetType ?? null)
      || existing.targetId !== (input.targetId ?? null) || existing.stage !== (input.stage ?? null)
      || existing.maxAttempts !== (input.maxAttempts ?? 3)) {
      throw new PersistenceConflictError();
    }
    return { value: existing, replayed: true };
  }

  async getJob(jobId: string) {
    const [row] = await this.database.select().from(jobs).where(eq(jobs.id, jobId)).limit(1);
    return row;
  }

  async updateJobStatus(jobId: string, status: JobStatus, changes: JobStatusChanges = {}) {
    const [row] = await this.database.update(jobs).set({
      status,
      updatedAt: now(),
      stage: changes.stage,
      result: changes.result,
      attempt: changes.attempt,
      errorCode: changes.errorCode,
      errorMessage: changes.errorMessage,
      startedAt: changes.startedAt,
      completedAt: changes.completedAt,
    }).where(eq(jobs.id, jobId)).returning();
    return row;
  }

  async createAiRun(input: CreateAiRunInput) {
    const [row] = await this.database.insert(aiRuns).values({
      id: input.id ?? randomUUID(), projectId: input.projectId, jobId: input.jobId,
      capability: input.capability, provider: input.provider, model: input.model,
      modelVersion: input.modelVersion, promptVersion: input.promptVersion,
      inputSnapshot: input.inputSnapshot, config: input.config,
      status: 'running', createdAt: now(),
    }).returning();
    return row;
  }

  async completeAiRun(aiRunId: string, outputSnapshot: JsonObject, latencyMs: number, costMetadata?: JsonObject) {
    const [row] = await this.database.update(aiRuns).set({
      status: 'succeeded', outputSnapshot, latencyMs, costMetadata, completedAt: now(),
    }).where(eq(aiRuns.id, aiRunId)).returning();
    return row;
  }

  async failAiRun(aiRunId: string, errorCode: string, latencyMs: number) {
    const [row] = await this.database.update(aiRuns).set({
      status: 'failed', errorCode, latencyMs, completedAt: now(),
    }).where(eq(aiRuns.id, aiRunId)).returning();
    return row;
  }

  async getAiRun(aiRunId: string) {
    const [row] = await this.database.select().from(aiRuns).where(eq(aiRuns.id, aiRunId)).limit(1);
    return row;
  }
}
