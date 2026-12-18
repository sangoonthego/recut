import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import type { RecutDatabase } from '../database/client';
import { creativeSetupVersions, productProfileVersions, products, projects } from '../database/schema';
import {
  CreativeSetupPrerequisiteError,
  CreativeSetupStateError,
  type CreativeSetupInputRecord,
  type CreativeSetupRecord,
  type CreativeSetupRepository,
} from '../../modules/creative-setup/repository';

type Transaction = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
type Executor = RecutDatabase | Transaction;

const now = () => new Date();

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

function platform(value: string | null): CreativeSetupRecord['platform'] {
  if (value === 'TikTok' || value === 'Meta Reels' || value === 'YouTube Shorts') return value;
  throw new Error('Stored Creative Setup platform violates the public contract.');
}

function objective(value: string | null): CreativeSetupRecord['objective'] {
  if (value === 'Chuyển đổi' || value === 'Nhận biết' || value === 'Click') return value;
  throw new Error('Stored Creative Setup objective violates the public contract.');
}

function aspectRatio(value: string | null): CreativeSetupRecord['aspectRatio'] {
  if (value === '9:16' || value === '1:1' || value === '16:9') return value;
  throw new Error('Stored Creative Setup aspect ratio violates the public contract.');
}

export function creativeSetupRecord(row: typeof creativeSetupVersions.$inferSelect): CreativeSetupRecord {
  const brand = (row.brandConstraints ?? {}) as Record<string, unknown>;
  const extra = (row.extraConstraints ?? {}) as Record<string, unknown>;

  return {
    id: row.id,
    projectId: row.projectId,
    version: row.versionNo,
    status: (row.status as 'draft' | 'approved' | 'superseded') ?? 'draft',
    platform: platform(row.platform),
    objective: objective(row.objective),
    durationSeconds: row.durationSec ?? 30,
    aspectRatio: aspectRatio(row.aspectRatio),
    language: row.language ?? 'vi',
    tone: row.tone ?? '',
    ...(typeof brand.cta === 'string' ? { cta: brand.cta } : {}),
    ...(Array.isArray(brand.creativeConstraints) ? { creativeConstraints: strings(brand.creativeConstraints) } : {}),
    ...(Array.isArray(brand.claimSafetyConstraints) ? { claimSafetyConstraints: strings(brand.claimSafetyConstraints) } : {}),
    ...(typeof extra.notes === 'string' ? { notes: extra.notes } : {}),
    ...(row.voiceConfig ? { voiceConfig: row.voiceConfig as Record<string, unknown> } : {}),
    ...(typeof extra.confirmedAt === 'string' ? { confirmedAt: extra.confirmedAt } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

async function hasApprovedProductProfile(database: Executor, projectId: string): Promise<boolean> {
  const [profile] = await database.select({ id: productProfileVersions.id })
    .from(productProfileVersions)
    .innerJoin(products, and(eq(products.id, productProfileVersions.productId), eq(products.projectId, projectId)))
    .where(eq(productProfileVersions.status, 'approved'))
    .limit(1);
  return Boolean(profile);
}

export class PostgresCreativeSetupRepository implements CreativeSetupRepository {
  constructor(private readonly database: RecutDatabase,
    private readonly scriptWorkActive: (tx: Transaction, projectId: string) => Promise<boolean> = async () => false) {}

  async isProjectProfileApproved(projectId: string, ownerUserId: string): Promise<boolean> {
    const [profile] = await this.database.select({ id: productProfileVersions.id })
      .from(productProfileVersions)
      .innerJoin(products, and(eq(products.id, productProfileVersions.productId), eq(products.projectId, projectId)))
      .innerJoin(projects, and(eq(projects.id, products.projectId), eq(projects.ownerUserId, ownerUserId)))
      .where(eq(productProfileVersions.status, 'approved'))
      .limit(1);
    return Boolean(profile);
  }

  async getOwnedSetup(setupId: string, ownerUserId: string): Promise<CreativeSetupRecord | undefined> {
    const [row] = await this.database.select({ setup: creativeSetupVersions })
      .from(creativeSetupVersions)
      .innerJoin(projects, and(eq(projects.id, creativeSetupVersions.projectId), eq(projects.ownerUserId, ownerUserId)))
      .where(eq(creativeSetupVersions.id, setupId))
      .limit(1);
    return row ? creativeSetupRecord(row.setup) : undefined;
  }

  async getLatestSetupByProject(projectId: string, ownerUserId: string): Promise<CreativeSetupRecord | undefined> {
    const [row] = await this.database.select({ setup: creativeSetupVersions })
      .from(creativeSetupVersions)
      .innerJoin(projects, and(eq(projects.id, creativeSetupVersions.projectId), eq(projects.ownerUserId, ownerUserId)))
      .where(eq(creativeSetupVersions.projectId, projectId))
      .orderBy(desc(creativeSetupVersions.versionNo))
      .limit(1);
    return row ? creativeSetupRecord(row.setup) : undefined;
  }

  async getAllSetupsByProject(projectId: string, ownerUserId: string): Promise<CreativeSetupRecord[]> {
    const rows = await this.database.select({ setup: creativeSetupVersions })
      .from(creativeSetupVersions)
      .innerJoin(projects, and(eq(projects.id, creativeSetupVersions.projectId), eq(projects.ownerUserId, ownerUserId)))
      .where(eq(creativeSetupVersions.projectId, projectId))
      .orderBy(desc(creativeSetupVersions.versionNo));
    return rows.map((r) => creativeSetupRecord(r.setup));
  }

  async saveSetupDraft(projectId: string, ownerUserId: string, input: CreativeSetupInputRecord): Promise<CreativeSetupRecord> {
    return this.database.transaction(async (transaction) => {
      const [project] = await transaction.select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.ownerUserId, ownerUserId)))
        .limit(1)
        .for('update');
      if (!project) throw new CreativeSetupPrerequisiteError('PROJECT_NOT_FOUND', 'Project not found.');

      const profileApproved = await hasApprovedProductProfile(transaction, projectId);
      if (!profileApproved) {
        throw new CreativeSetupPrerequisiteError('PROFILE_NOT_CONFIRMED', 'Product Profile must be confirmed before Creative Setup.');
      }

      const [latest] = await transaction.select().from(creativeSetupVersions)
        .where(eq(creativeSetupVersions.projectId, projectId))
        .orderBy(desc(creativeSetupVersions.versionNo))
        .limit(1);

      const brandConstraints: Record<string, unknown> = {
        ...(input.cta ? { cta: input.cta } : {}),
        ...(input.creativeConstraints ? { creativeConstraints: input.creativeConstraints } : {}),
        ...(input.claimSafetyConstraints ? { claimSafetyConstraints: input.claimSafetyConstraints } : {}),
      };
      const extraConstraints: Record<string, unknown> = {
        ...(input.notes ? { notes: input.notes } : {}),
      };

      if (latest && latest.status === 'draft') {
        const [updated] = await transaction.update(creativeSetupVersions)
          .set({
            platform: input.platform,
            objective: input.objective,
            durationSec: input.durationSeconds,
            aspectRatio: input.aspectRatio,
            language: input.language,
            tone: input.tone,
            voiceConfig: input.voiceConfig ?? {},
            brandConstraints,
            extraConstraints,
          })
          .where(eq(creativeSetupVersions.id, latest.id))
          .returning();
        return creativeSetupRecord(updated);
      }

      const nextVersionNo = latest ? latest.versionNo + 1 : 1;
      const createdAt = now();
      const [created] = await transaction.insert(creativeSetupVersions)
        .values({
          id: randomUUID(),
          projectId,
          versionNo: nextVersionNo,
          platform: input.platform,
          objective: input.objective,
          durationSec: input.durationSeconds,
          aspectRatio: input.aspectRatio,
          language: input.language,
          tone: input.tone,
          voiceConfig: input.voiceConfig ?? {},
          brandConstraints,
          extraConstraints,
          status: 'draft',
          createdBy: ownerUserId,
          createdAt,
        })
        .returning();
      return creativeSetupRecord(created);
    });
  }

  async confirmSetup(setupId: string, ownerUserId: string): Promise<CreativeSetupRecord | undefined> {
    const existing = await this.getOwnedSetup(setupId, ownerUserId);
    if (!existing) return undefined;

    return this.database.transaction(async (transaction) => {
      const [project] = await transaction.select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, existing.projectId), eq(projects.ownerUserId, ownerUserId)))
        .limit(1)
        .for('update');
      if (!project) return undefined;

      const profileApproved = await hasApprovedProductProfile(transaction, existing.projectId);
      if (!profileApproved) {
        throw new CreativeSetupPrerequisiteError('PROFILE_NOT_CONFIRMED', 'Product Profile must be confirmed before Creative Setup.');
      }

      const [current] = await transaction.select().from(creativeSetupVersions)
        .where(and(eq(creativeSetupVersions.id, setupId), eq(creativeSetupVersions.projectId, existing.projectId)))
        .limit(1);
      if (!current) return undefined;
      if (current.status === 'approved') return creativeSetupRecord(current);
      if (await this.scriptWorkActive(transaction, existing.projectId))
        throw new CreativeSetupStateError('SCRIPT_GENERATION_ACTIVE', 'Control Script generation is active.');
      if (current.status !== 'draft') {
        throw new CreativeSetupStateError('SETUP_NOT_CONFIRMABLE', 'Only the latest draft Creative Setup can be confirmed.');
      }

      const [latest] = await transaction.select({ id: creativeSetupVersions.id })
        .from(creativeSetupVersions)
        .where(eq(creativeSetupVersions.projectId, existing.projectId))
        .orderBy(desc(creativeSetupVersions.versionNo))
        .limit(1);
      if (latest?.id !== setupId) {
        throw new CreativeSetupStateError('SETUP_NOT_CONFIRMABLE', 'Only the latest draft Creative Setup can be confirmed.');
      }

      await transaction.update(creativeSetupVersions)
        .set({ status: 'superseded' })
        .where(and(
          eq(creativeSetupVersions.projectId, existing.projectId),
          eq(creativeSetupVersions.status, 'approved'),
        ));

      const confirmedTime = now().toISOString();
      const currentExtra = (current.extraConstraints ?? {}) as Record<string, unknown>;
      const [updated] = await transaction.update(creativeSetupVersions)
        .set({
          status: 'approved',
          extraConstraints: { ...currentExtra, confirmedAt: confirmedTime },
        })
        .where(and(eq(creativeSetupVersions.id, setupId), eq(creativeSetupVersions.status, 'draft')))
        .returning();
      if (!updated) {
        throw new CreativeSetupStateError('SETUP_NOT_CONFIRMABLE', 'Only the latest draft Creative Setup can be confirmed.');
      }

      await transaction.update(projects)
        .set({ status: 'SETUP_READY', currentStage: '3', updatedAt: now() })
        .where(eq(projects.id, existing.projectId));

      return creativeSetupRecord(updated);
    });
  }
}
