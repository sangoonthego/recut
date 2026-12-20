import { randomUUID } from 'node:crypto';
import { canonicalJson as canonical } from '../kernel/canonical-json';
import { and, desc, eq, max, sql } from 'drizzle-orm';
import type { components as PublicComponents } from '../../../../contracts/generated/public';
import type { components as AiComponents } from '../../../../contracts/generated/internal-ai';
import { PersistenceConflictError } from '../../modules/foundation';
import type {
  CompleteProductProfileInput,
  ProductInformationRecord,
  ProductProfileJobRecord,
  ProductProfileRecord,
  ProductProfileRepository,
  StartProfileJobInput,
} from '../../modules/product-profile/repository';
import { ProductProfileConfirmationError, ProductProfileJobStateError } from '../../modules/product-profile/repository';
import type { RecutDatabase } from '../database/client';
import { aiRuns, jobs, productProfileVersions, productSources, products, projects } from '../database/schema';

type PublicDto = PublicComponents['schemas'];
type AiDto = AiComponents['schemas'];
type Transaction = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
type Executor = RecutDatabase | Transaction;

const now = () => new Date();


function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function productInputFrom(value: unknown, fallback: { name: string | null; brand: string | null; category: string | null }): PublicDto['ProductInput'] {
  const raw = object(value);
  return {
    name: typeof raw.name === 'string' ? raw.name : fallback.name ?? '',
    brand: typeof raw.brand === 'string' ? raw.brand : fallback.brand ?? '',
    category: raw.category === 'Cosmetics' ? 'Cosmetics' : 'Skincare',
    description: typeof raw.description === 'string' ? raw.description : '',
    ...(typeof raw.sourceUrl === 'string' ? { sourceUrl: raw.sourceUrl } : {}),
    ...(typeof raw.productType === 'string' ? { productType: raw.productType } : {}),
    benefits: strings(raw.benefits),
    ingredients: strings(raw.ingredients),
    claims: strings(raw.claims),
    ...(typeof raw.targetAudience === 'string' ? { targetAudience: raw.targetAudience } : {}),
  };
}

function productRecord(row: typeof products.$inferSelect, input: PublicDto['ProductInput']): ProductInformationRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    name: input.name,
    brand: input.brand,
    category: input.category,
    description: input.description,
    ...(input.sourceUrl ? { sourceUrl: input.sourceUrl } : {}),
    ...(input.productType ? { productType: input.productType } : {}),
    benefits: input.benefits ?? [],
    ingredients: input.ingredients ?? [],
    claims: input.claims ?? [],
    ...(input.targetAudience ? { targetAudience: input.targetAudience } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function jobRecord(row: typeof jobs.$inferSelect): ProductProfileJobRecord {
  const payload = object(row.payload);
  const result = object(row.result);
  return {
    id: row.id,
    projectId: row.projectId,
    productId: typeof payload.productId === 'string' ? payload.productId : row.targetId ?? '',
    status: row.status as ProductProfileJobRecord['status'],
    ...(row.stage === 'ANALYZING' || row.stage === 'VALIDATING' ? { stage: row.stage } : {}),
    attempt: row.attempt,
    maxAttempts: row.maxAttempts,
    ...(result.kind === 'PRODUCT_PROFILE' && typeof result.id === 'string' && typeof result.version === 'number'
      ? { result: { kind: 'PRODUCT_PROFILE' as const, id: result.id, version: result.version } } : {}),
    ...(row.errorCode ? { errorCode: row.errorCode } : {}),
    ...(row.errorMessage ? { errorMessage: row.errorMessage } : {}),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function profileRecord(row: typeof productProfileVersions.$inferSelect, projectId: string): ProductProfileRecord {
  const trace = object(row.sourceTrace);
  const provenance = object(trace.provenance) as AiDto['ProductIntelligenceResult']['provenance'];
  const facts: AiDto['ProductIntelligenceResult']['facts'] = {
    name: row.name ?? '',
    brand: row.brand ?? '',
    category: row.category === 'Cosmetics' ? 'Cosmetics' : 'Skincare',
    summary: row.description ?? '',
    ...(typeof trace.productType === 'string' ? { productType: trace.productType } : {}),
    benefits: strings(row.benefits),
    usps: strings(row.usps),
    ingredients: strings(row.ingredients),
    claims: strings(row.claims),
    ...(row.targetAudience ? { targetAudience: row.targetAudience } : {}),
    useCases: strings(trace.useCases),
    evidence: Array.isArray(trace.evidence) ? trace.evidence as AiDto['ProductIntelligenceResult']['facts']['evidence'] : [],
    missingFields: strings(row.missingFields),
  };
  return {
    id: row.id,
    projectId,
    productId: row.productId,
    version: row.versionNo,
    status: (row.status ?? 'draft') as ProductProfileRecord['status'],
    facts,
    provenance,
    ...(row.confirmedAt ? { confirmedAt: row.confirmedAt.toISOString() } : {}),
  };
}

async function ownedProject(executor: Executor, projectId: string, ownerUserId: string) {
  const [row] = await executor.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.ownerUserId, ownerUserId))).limit(1);
  return row;
}

const softDeleteColCache = new WeakMap<RecutDatabase, Promise<boolean>>();
function hasDesignSoftDeleteColumn(database: RecutDatabase): Promise<boolean> {
  let cached = softDeleteColCache.get(database);
  if (!cached) {
    cached = database.execute<{ exists: boolean }>(sql`
      select exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'design_campaigns' and column_name = 'deleted_at'
      ) as exists
    `).then(r => Boolean(r.rows[0]?.exists)).catch(() => false);
    softDeleteColCache.set(database, cached);
  }
  return cached;
}

export class PostgresProductProfileRepository implements ProductProfileRepository {
  constructor(private readonly database: RecutDatabase,
    private readonly scriptWorkActive: (tx: Transaction, projectId: string) => Promise<boolean> = async () => false,
    private readonly pinJob?: (tx: Transaction, jobId: string, projectId: string) => Promise<void>) {}

  private async latestSource(executor: Executor, productId: string) {
    const [source] = await executor.select().from(productSources)
      .where(eq(productSources.productId, productId)).orderBy(desc(productSources.createdAt)).limit(1);
    return source;
  }

  async putProduct(projectId: string, ownerUserId: string, input: PublicDto['ProductInput']) {
    const checkSoftDelete = await hasDesignSoftDeleteColumn(this.database);
    return this.database.transaction(async (transaction) => {
      const [project] = await transaction.select({ id: projects.id }).from(projects)
        .where(and(
          eq(projects.id, projectId),
          eq(projects.ownerUserId, ownerUserId),
          sql`${projects.status} is distinct from 'ARCHIVED'`,
          checkSoftDelete
            ? sql`not exists (select 1 from design_campaigns dc where dc.project_id = ${projects.id} and dc.deleted_at is not null)`
            : undefined,
        ))
        .for('update');
      if (!project) return undefined;
      const createdAt = sql`statement_timestamp()`;
      const fields = { name: input.name, brand: input.brand, category: input.category };
      const [row] = await transaction.insert(products)
        .values({ id: randomUUID(), projectId, ...fields, createdAt, updatedAt: createdAt })
        .onConflictDoUpdate({ target: products.projectId, set: { ...fields, updatedAt: sql`clock_timestamp()` } })
        .returning();
      // The upsert holds the Product lock, so source history follows the serialized writes.
      const latest = await this.latestSource(transaction, row.id);
      if (!latest || canonical(latest.rawPayload) !== canonical(input)) {
        await transaction.insert(productSources).values({
          id: randomUUID(), productId: row.id, sourceType: input.sourceUrl ? 'url' : 'manual',
          sourceUrl: input.sourceUrl, rawPayload: input as Record<string, unknown>, scrapeStatus: 'provided',
          createdBy: ownerUserId, createdAt: sql`clock_timestamp()`,
        });
      }
      await transaction.update(projects).set({ status: 'PRODUCT_READY', currentStage: '1', updatedAt: row.updatedAt })
        .where(eq(projects.id, projectId));
      return productRecord(row, input);
    });
  }

  async updateProduct(productId: string, ownerUserId: string, input: PublicDto['UpdateProductRequest']) {
    const current = await this.getOwnedProduct(productId, ownerUserId);
    if (!current) return undefined;
    const merged: PublicDto['ProductInput'] = {
      name: input.name ?? current.name,
      brand: input.brand ?? current.brand,
      category: input.category ?? current.category,
      description: input.description ?? current.description,
      ...(input.sourceUrl ?? current.sourceUrl ? { sourceUrl: input.sourceUrl ?? current.sourceUrl } : {}),
      ...(input.productType ?? current.productType ? { productType: input.productType ?? current.productType } : {}),
      benefits: input.benefits ?? current.benefits,
      ingredients: input.ingredients ?? current.ingredients,
      claims: input.claims ?? current.claims,
      ...(input.targetAudience ?? current.targetAudience ? { targetAudience: input.targetAudience ?? current.targetAudience } : {}),
    };
    return this.putProduct(current.projectId, ownerUserId, merged);
  }

  async getOwnedProductByProject(projectId: string, ownerUserId: string) {
    const [row] = await this.database.select({ product: products }).from(products)
      .innerJoin(projects, and(eq(projects.id, products.projectId), eq(projects.ownerUserId, ownerUserId)))
      .where(eq(products.projectId, projectId)).limit(1);
    if (!row) return undefined;
    const source = await this.latestSource(this.database, row.product.id);
    return productRecord(row.product, productInputFrom(source?.rawPayload, row.product));
  }

  async getOwnedProduct(productId: string, ownerUserId: string) {
    const [row] = await this.database.select({ product: products }).from(products)
      .innerJoin(projects, and(eq(projects.id, products.projectId), eq(projects.ownerUserId, ownerUserId)))
      .where(eq(products.id, productId)).limit(1);
    if (!row) return undefined;
    const source = await this.latestSource(this.database, row.product.id);
    return productRecord(row.product, productInputFrom(source?.rawPayload, row.product));
  }

  async getProductForJob(productId: string, projectId: string) {
    const [row] = await this.database.select().from(products)
      .where(and(eq(products.id, productId), eq(products.projectId, projectId))).limit(1);
    if (!row) return undefined;
    const source = await this.latestSource(this.database, row.id);
    return productRecord(row, productInputFrom(source?.rawPayload, row));
  }

  private async profileByRow(row: typeof productProfileVersions.$inferSelect | undefined, ownerUserId: string) {
    if (!row) return undefined;
    const product = await this.getOwnedProduct(row.productId, ownerUserId);
    return product ? profileRecord(row, product.projectId) : undefined;
  }

  async getOwnedProfile(profileId: string, ownerUserId: string) {
    const [row] = await this.database.select().from(productProfileVersions).where(eq(productProfileVersions.id, profileId)).limit(1);
    return this.profileByRow(row, ownerUserId);
  }

  async getLatestProfileByProject(projectId: string, ownerUserId: string) {
    const [row] = await this.database.select({ profile: productProfileVersions }).from(productProfileVersions)
      .innerJoin(products, eq(products.id, productProfileVersions.productId))
      .innerJoin(projects, and(eq(projects.id, products.projectId), eq(projects.ownerUserId, ownerUserId)))
      .where(eq(products.projectId, projectId)).orderBy(desc(productProfileVersions.versionNo)).limit(1);
    return row ? profileRecord(row.profile, projectId) : undefined;
  }

  async confirmProfile(profileId: string, ownerUserId: string) {
    const owned = await this.getOwnedProfile(profileId, ownerUserId);
    if (!owned) return undefined;
    if (owned.status === 'approved') return owned;
    return this.database.transaction(async (transaction) => {
      await transaction.execute(sql`select id from ${projects} where ${projects.id} = ${owned.projectId} for update`);
      await transaction.execute(sql`select id from ${productProfileVersions} where ${productProfileVersions.id} = ${profileId} for update`);
      const [current] = await transaction.select().from(productProfileVersions).where(eq(productProfileVersions.id, profileId));
      if (current?.status === 'approved') return profileRecord(current, owned.projectId);
      if (await this.scriptWorkActive(transaction, owned.projectId)) throw new ProductProfileConfirmationError('SCRIPT_GENERATION_ACTIVE');
      await transaction.update(productProfileVersions).set({ status: 'superseded' }).where(and(
        eq(productProfileVersions.productId, owned.productId), eq(productProfileVersions.status, 'approved'),
      ));
      const [row] = await transaction.update(productProfileVersions).set({ status: 'approved', confirmedBy: ownerUserId, confirmedAt: now() })
        .where(eq(productProfileVersions.id, profileId)).returning();
      await transaction.update(projects).set({ status: 'PROFILE_CONFIRMED', currentStage: '2', updatedAt: now() })
        .where(eq(projects.id, owned.projectId));
      return profileRecord(row, owned.projectId);
    });
  }

  async createProductProfileJob(input: StartProfileJobInput) {
    return this.database.transaction(async transaction => {
    await transaction.execute(sql`select id from ${projects} where id=${input.projectId} for update`);
    const createdAt = now();
    const payload = { productId: input.productId, ...(input.reason ? { reason: input.reason } : {}) };
    const [created] = await transaction.insert(jobs).values({
      id: randomUUID(), projectId: input.projectId, jobType: 'PRODUCT_PROFILE', targetType: 'product', targetId: input.productId,
      status: 'QUEUED', idempotencyKey: input.idempotencyKey, payload, maxAttempts: 3, createdAt, updatedAt: createdAt,
    }).onConflictDoNothing({ target: [jobs.projectId, jobs.jobType, jobs.idempotencyKey] }).returning();
    if (created) {
      await this.pinJob?.(transaction, created.id, input.projectId);
      return { value: jobRecord(created), replayed: false };
    }
    const [existing] = await transaction.select().from(jobs).where(and(eq(jobs.projectId, input.projectId),
      eq(jobs.jobType, 'PRODUCT_PROFILE'), eq(jobs.idempotencyKey, input.idempotencyKey))).limit(1);
    if (!existing || canonical(existing.payload) !== canonical(payload)) throw new PersistenceConflictError();
    return { value: jobRecord(existing), replayed: true };
    });
  }

  async getOwnedProductProfileJob(jobId: string, ownerUserId: string) {
    const [row] = await this.database.select({ job: jobs }).from(jobs)
      .innerJoin(projects, and(eq(projects.id, jobs.projectId), eq(projects.ownerUserId, ownerUserId)))
      .where(and(eq(jobs.id, jobId), eq(jobs.jobType, 'PRODUCT_PROFILE'))).limit(1);
    return row ? jobRecord(row.job) : undefined;
  }

  async getLatestProductProfileJob(projectId: string, ownerUserId: string) {
    const [row] = await this.database.select({ job: jobs }).from(jobs)
      .innerJoin(projects, and(eq(projects.id, jobs.projectId), eq(projects.ownerUserId, ownerUserId)))
      .where(and(eq(jobs.projectId, projectId), eq(jobs.jobType, 'PRODUCT_PROFILE')))
      .orderBy(desc(jobs.createdAt)).limit(1);
    return row ? jobRecord(row.job) : undefined;
  }

  async claimNextProductProfileJob() {
    return this.database.transaction(async (transaction) => {
      const selected = await transaction.execute<{ id: string }>(sql`
        select id from ${jobs} where ${jobs.jobType} = 'PRODUCT_PROFILE' and ${jobs.status} = 'QUEUED'
        order by ${jobs.createdAt} asc for update skip locked limit 1
      `);
      const id = selected.rows[0]?.id;
      if (!id) return undefined;
      const [row] = await transaction.update(jobs).set({ status: 'RUNNING', stage: 'ANALYZING',
        attempt: sql`${jobs.attempt} + 1`, startedAt: now(), updatedAt: now(), errorCode: null, errorMessage: null })
        .where(eq(jobs.id, id)).returning();
      return jobRecord(row);
    });
  }

  async requeueProductProfileJob(jobId: string, ownerUserId: string) {
    return this.database.transaction(async (transaction) => {
      // Serialize retry eligibility with cancellation and worker claim on the owned Job.
      const locked = await transaction.execute<{ id: string }>(sql`
        select j.id from ${jobs} j
        inner join ${projects} p on p.id = j.project_id
        where j.id = ${jobId} and j.job_type = 'PRODUCT_PROFILE' and p.owner_user_id = ${ownerUserId}
        for update of j
      `);
      if (!locked.rows[0]) return undefined;
      const [current] = await transaction.select().from(jobs).where(eq(jobs.id, jobId)).limit(1);
      if (!current) return undefined;
      if (['QUEUED', 'RUNNING', 'SUCCEEDED'].includes(current.status)) return jobRecord(current);
      if (current.status !== 'FAILED_RETRYABLE') throw new ProductProfileJobStateError('JOB_NOT_RETRYABLE');
      const [row] = await transaction.update(jobs).set({ status: 'QUEUED', stage: null, errorCode: null, errorMessage: null, updatedAt: now() })
        .where(eq(jobs.id, jobId)).returning();
      return jobRecord(row);
    });
  }

  async cancelProductProfileJob(jobId: string, ownerUserId: string) {
    return this.database.transaction(async (transaction) => {
      // 1. Validate ownership and lock the specific job row atomically
      // This serializes cancel against worker claimNextProductProfileJob()
      const locked = await transaction.execute<{ id: string }>(sql`
        select j.id from ${jobs} j
        inner join ${projects} p on p.id = j.project_id
        where j.id = ${jobId} and j.job_type = 'PRODUCT_PROFILE' and p.owner_user_id = ${ownerUserId}
        for update of j
      `);

      if (!locked.rows[0]) {
        // Job not found or not owned by the requesting user
        return undefined;
      }

      // 2. Read the authoritative locked job state within this transaction
      const [current] = await transaction.select().from(jobs)
        .where(eq(jobs.id, jobId)).limit(1);
      if (!current) return undefined;

      // 3. Replay check: already CANCELLED returns existing record unchanged (JR-TC-004)
      if (current.status === 'CANCELLED') {
        return jobRecord(current);
      }

      // 4. Eligibility check: only QUEUED and FAILED_RETRYABLE may be cancelled (JR-TC-005, JR-TC-006, JR-TC-015)
      if (!['QUEUED', 'FAILED_RETRYABLE'].includes(current.status)) {
        throw new ProductProfileJobStateError('JOB_NOT_CANCELLABLE');
      }

      // 5. Atomic state update: reset status, stage, error fields, and update timestamps (JR-TC-001, JR-TC-003)
      const timestamp = now();
      const [updated] = await transaction.update(jobs).set({
        status: 'CANCELLED',
        stage: null,
        errorCode: null,
        errorMessage: null,
        updatedAt: timestamp,
        completedAt: timestamp,
      }).where(eq(jobs.id, jobId)).returning();

      return jobRecord(updated);
    });
  }

  async recoverInterruptedProductProfileJobs() {
    const rows = await this.database.update(jobs).set({
      status: sql`case when ${jobs.attempt} >= ${jobs.maxAttempts} then 'FAILED_FINAL' else 'FAILED_RETRYABLE' end`,
      stage: null, errorCode: 'WORKER_INTERRUPTED', errorMessage: 'Worker stopped while processing; retry the same job.',
      updatedAt: now(), completedAt: sql`case when ${jobs.attempt} >= ${jobs.maxAttempts} then now() else null end`,
    })
      .where(and(eq(jobs.jobType, 'PRODUCT_PROFILE'), eq(jobs.status, 'RUNNING'))).returning({ id: jobs.id });
    return rows.length;
  }

  async createProductIntelligenceRun(job: ProductProfileJobRecord, input: AiDto['ProductIntelligenceInput'], descriptor: {
    provider: string; model: string; modelVersion: string; promptVersion: string; configurationVersion: string;
  }) {
    const [row] = await this.database.insert(aiRuns).values({ id: randomUUID(), projectId: job.projectId, jobId: job.id,
      capability: 'product-intelligence', provider: descriptor.provider, model: descriptor.model,
      modelVersion: descriptor.modelVersion, promptVersion: descriptor.promptVersion,
      inputSnapshot: input as Record<string, unknown>, config: { configurationVersion: descriptor.configurationVersion },
      status: 'running', createdAt: now() }).returning({ id: aiRuns.id });
    return row;
  }

  async completeProductProfile(input: CompleteProductProfileInput) {
    return this.database.transaction(async (transaction) => {
      const [job] = await transaction.select().from(jobs).where(eq(jobs.id, input.jobId)).limit(1);
      if (!job || job.status !== 'RUNNING' || !job.targetId) throw new ProductProfileJobStateError('JOB_NOT_RUNNING');
      await transaction.execute(sql`select id from ${products} where ${products.id} = ${job.targetId} for update`);
      const [version] = await transaction.select({ value: max(productProfileVersions.versionNo) }).from(productProfileVersions)
        .where(eq(productProfileVersions.productId, job.targetId));
      const versionNo = (version?.value ?? 0) + 1;
      const profileId = randomUUID();
      const facts = input.output.facts;
      const [profile] = await transaction.insert(productProfileVersions).values({ id: profileId, productId: job.targetId,
        versionNo, status: 'draft', name: facts.name, brand: facts.brand, category: facts.category,
        description: facts.summary, benefits: facts.benefits, usps: facts.usps, ingredients: facts.ingredients,
        claims: facts.claims, targetAudience: facts.targetAudience, missingFields: facts.missingFields,
        sourceTrace: { productType: facts.productType, useCases: facts.useCases, evidence: facts.evidence,
          provenance: input.output.provenance }, aiRunId: input.aiRunId, createdAt: now() }).returning();
      await transaction.update(aiRuns).set({ status: 'succeeded', outputSnapshot: input.output as Record<string, unknown>,
        latencyMs: input.latencyMs, completedAt: now() }).where(eq(aiRuns.id, input.aiRunId));
      await transaction.update(jobs).set({ status: 'SUCCEEDED', stage: null,
        result: { kind: 'PRODUCT_PROFILE', id: profileId, version: versionNo }, updatedAt: now(), completedAt: now() })
        .where(eq(jobs.id, input.jobId));
      await transaction.update(projects).set({ status: 'PRODUCT_READY', currentStage: '2', updatedAt: now() })
        .where(eq(projects.id, job.projectId));
      return profileRecord(profile, job.projectId);
    });
  }

  async failProductProfileJob(job: ProductProfileJobRecord, aiRunId: string | undefined, code: string, message: string,
    retryable: boolean, latencyMs: number) {
    return this.database.transaction(async (transaction) => {
      if (aiRunId) await transaction.update(aiRuns).set({ status: 'failed', errorCode: code, latencyMs, completedAt: now() })
        .where(eq(aiRuns.id, aiRunId));
      const final = !retryable || job.attempt >= job.maxAttempts;
      const [row] = await transaction.update(jobs).set({ status: final ? 'FAILED_FINAL' : 'FAILED_RETRYABLE', stage: null,
        errorCode: code, errorMessage: message, updatedAt: now(), completedAt: final ? now() : null })
        .where(eq(jobs.id, job.id)).returning();
      return jobRecord(row);
    });
  }
}
