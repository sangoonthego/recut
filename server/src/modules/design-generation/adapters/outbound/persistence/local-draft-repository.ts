import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type {
  DesignDraftRepository,
  EnsureDraftResult,
  SaveAnalysisJobResult,
} from '../../../application/ports/draft-repository';
import { DesignCampaignError } from '../../../domain/campaign/campaign-errors';
import {
  DESIGN_DRAFT_SCHEMA_VERSION,
  type DesignAnalysisJobRecord,
  type DesignCampaignDraftRecord,
} from '../../../domain/draft/draft-state';
import { assertSafeDesignId } from '../../../domain/media';
import { isPathInside, openVerifiedStorageRoot, type VerifiedStorageRoot } from '../storage/storage-root';

const MAX_DRAFT_JSON_BYTES = 256 * 1024;

function validateDraftRecord(raw: unknown): DesignCampaignDraftRecord {
  if (typeof raw !== 'object' || raw === null) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', 'Persisted campaign draft is not an object.');
  }
  const obj = raw as Record<string, unknown>;
  if (
    obj.schemaVersion !== DESIGN_DRAFT_SCHEMA_VERSION
    || typeof obj.id !== 'string'
    || typeof obj.projectId !== 'string'
    || typeof obj.productId !== 'string'
    || typeof obj.ownerUserId !== 'string'
    || typeof obj.revision !== 'number'
    || !Number.isSafeInteger(obj.revision)
    || obj.revision < 1
    || (obj.state !== 'DRAFT' && obj.state !== 'READY')
    || typeof obj.title !== 'string'
    || !Array.isArray(obj.referenceIds)
    || typeof obj.settings !== 'object'
    || obj.settings === null
  ) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', 'Persisted campaign draft failed validation.');
  }
  return Object.freeze(raw as DesignCampaignDraftRecord);
}

/**
 * Isolated in-memory DesignDraftRepository for unit and HTTP tests.
 */
export class InMemoryDesignDraftRepository implements DesignDraftRepository {
  private readonly draftsById = new Map<string, DesignCampaignDraftRecord>();
  private readonly projectIndex = new Map<string, string>();
  private readonly analysisJobsById = new Map<string, DesignAnalysisJobRecord>();
  private readonly analysisIdempotency = new Map<string, string>();

  async ensureDraft(initial: DesignCampaignDraftRecord): Promise<EnsureDraftResult> {
    const existingId = this.projectIndex.get(initial.projectId);
    if (existingId) {
      const existing = this.draftsById.get(existingId)!;
      if (existing.ownerUserId !== initial.ownerUserId) {
        throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Campaign does not belong to current user.');
      }
      return { draft: existing, created: false };
    }
    this.draftsById.set(initial.id, initial);
    this.projectIndex.set(initial.projectId, initial.id);
    return { draft: initial, created: true };
  }

  async findByProject(projectId: string, ownerUserId: string): Promise<DesignCampaignDraftRecord | undefined> {
    const id = this.projectIndex.get(projectId);
    if (!id) return undefined;
    const found = this.draftsById.get(id);
    return found && found.ownerUserId === ownerUserId ? found : undefined;
  }

  async findOwnedById(campaignId: string, ownerUserId: string): Promise<DesignCampaignDraftRecord | undefined> {
    const found = this.draftsById.get(campaignId);
    return found && found.ownerUserId === ownerUserId ? found : undefined;
  }

  async saveDraft(
    nextDraft: DesignCampaignDraftRecord,
    expectedRevision: number,
  ): Promise<DesignCampaignDraftRecord> {
    const current = this.draftsById.get(nextDraft.id);
    if (!current || current.revision !== expectedRevision) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_CONFLICT',
        `Draft revision conflict saving campaign ${nextDraft.id} (expected ${expectedRevision}).`,
      );
    }
    this.draftsById.set(nextDraft.id, nextDraft);
    return nextDraft;
  }

  async saveAnalysisJob(job: DesignAnalysisJobRecord): Promise<SaveAnalysisJobResult> {
    const key = `${job.campaignId}::${job.idempotencyKey}`;
    const existingId = this.analysisIdempotency.get(key);
    if (existingId) {
      const existing = this.analysisJobsById.get(existingId)!;
      if (existing.inputDigest !== job.inputDigest) {
        throw new DesignCampaignError(
          'DESIGN_CAMPAIGN_IDEMPOTENCY_CONFLICT',
          'Analysis Idempotency-Key already used with different campaign inputs.',
        );
      }
      return { job: existing, replayed: true };
    }
    this.analysisJobsById.set(job.jobId, job);
    this.analysisIdempotency.set(key, job.jobId);
    return { job, replayed: false };
  }

  async findOwnedAnalysisJob(jobId: string, ownerUserId: string): Promise<DesignAnalysisJobRecord | undefined> {
    const found = this.analysisJobsById.get(jobId);
    return found && found.ownerUserId === ownerUserId ? found : undefined;
  }
}

async function atomicWriteJson(dirPath: string, filePath: string, data: unknown): Promise<void> {
  const encoded = Buffer.from(JSON.stringify(data, null, 2) + '\n', 'utf8');
  if (encoded.byteLength > MAX_DRAFT_JSON_BYTES) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', 'Draft state exceeds maximum JSON size.');
  }
  await mkdir(dirPath, { recursive: true, mode: 0o700 });
  const tempPath = join(dirPath, `.tmp-${randomBytes(8).toString('hex')}.json`);
  try {
    await writeFile(tempPath, encoded, { mode: 0o600 });
    await rename(tempPath, filePath);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

interface PersistedDraftEnvelope {
  readonly draft: DesignCampaignDraftRecord;
  readonly analysisJobs: readonly DesignAnalysisJobRecord[];
}

/**
 * Development-only external-disk DesignDraftRepository storing editable campaign drafts atomically
 * under `<RECUT_DESIGN_STORAGE_ROOT>/drafts/` outside the repository and outside `.recut-data/`.
 * Survives browser refreshes and backend restarts without misusing `jobs` or requiring DB migrations.
 * Replace with a dedicated PostgreSQL `design_campaigns` table once D4 migration authority is granted.
 */
export async function openLocalFileDesignDraftRepository(options: {
  readonly root: string;
  readonly repositoryRoot?: string;
}): Promise<DesignDraftRepository> {
  const verifiedRoot: VerifiedStorageRoot = await openVerifiedStorageRoot(options.root, options.repositoryRoot);
  const draftsDir = resolve(join(verifiedRoot.path, 'drafts'));
  if (!isPathInside(draftsDir, verifiedRoot.path)) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', 'Draft directory escaped verified root.');
  }
  await mkdir(draftsDir, { recursive: true, mode: 0o700 });

  // Hydrate existing persisted drafts on startup (survives backend restart).
  const memory = new InMemoryDesignDraftRepository();
  const analysisByCampaign = new Map<string, DesignAnalysisJobRecord[]>();
  const entries = await readdir(draftsDir).catch(() => []);
  for (const name of entries) {
    if (!name.endsWith('.json') || name.startsWith('.tmp-')) continue;
    const filePath = join(draftsDir, name);
    const raw = JSON.parse(await readFile(filePath, 'utf8')) as PersistedDraftEnvelope;
    const draft = validateDraftRecord(raw.draft);
    await memory.ensureDraft(draft);
    const jobs = Array.isArray(raw.analysisJobs) ? raw.analysisJobs : [];
    analysisByCampaign.set(draft.id, [...jobs]);
    for (const job of jobs) {
      await memory.saveAnalysisJob(job);
    }
  }

  async function persistCampaign(draft: DesignCampaignDraftRecord): Promise<void> {
    await verifiedRoot.assertUnchanged();
    const safeId = assertSafeDesignId(draft.id, 'campaignId');
    const filePath = resolve(join(draftsDir, `${safeId}.json`));
    if (!isPathInside(filePath, verifiedRoot.path)) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', 'Draft file path escaped verified root.');
    }
    const envelope: PersistedDraftEnvelope = {
      draft,
      analysisJobs: analysisByCampaign.get(draft.id) ?? [],
    };
    await atomicWriteJson(draftsDir, filePath, envelope);
  }

  return {
    async ensureDraft(initial): Promise<EnsureDraftResult> {
      const result = await memory.ensureDraft(initial);
      if (result.created) {
        analysisByCampaign.set(result.draft.id, []);
        await persistCampaign(result.draft);
      }
      return result;
    },

    findByProject: (projectId, ownerUserId) => memory.findByProject(projectId, ownerUserId),
    findOwnedById: (campaignId, ownerUserId) => memory.findOwnedById(campaignId, ownerUserId),

    async saveDraft(nextDraft, expectedRevision): Promise<DesignCampaignDraftRecord> {
      const saved = await memory.saveDraft(nextDraft, expectedRevision);
      await persistCampaign(saved);
      return saved;
    },

    async saveAnalysisJob(job): Promise<SaveAnalysisJobResult> {
      const result = await memory.saveAnalysisJob(job);
      if (!result.replayed) {
        const list = analysisByCampaign.get(job.campaignId) ?? [];
        list.push(result.job);
        analysisByCampaign.set(job.campaignId, list);
        const draft = await memory.findOwnedById(job.campaignId, job.ownerUserId);
        if (draft) await persistCampaign(draft);
      }
      return result;
    },

    findOwnedAnalysisJob: (jobId, ownerUserId) => memory.findOwnedAnalysisJob(jobId, ownerUserId),
  };
}

