import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { designDigest } from '../ai/src/design-generation/contract';
import type {
  DesignArtifactRepository,
  NewDesignArtifactRecord,
  PersistedDesignArtifact,
} from '../server/src/modules/design-generation/application/ports/artifact-repository';
import type {
  DesignWorker,
  JobLookupInput,
  RetrieveOutputInput,
  StageReferenceInput,
  SubmitJobInput,
  WorkerCapabilities,
  WorkerHealth,
  WorkerJobStatus,
  WorkerProfileCapabilities,
  WorkerReceipt,
  WorkerStageReceipt,
} from '../server/src/modules/design-generation/application/ports/design-worker';
import type {
  AuthorizedProductMediaBytes,
  ProductMediaReader,
} from '../server/src/modules/design-generation/application/ports/product-media-reader';
import type { VerifiedGeneratedPng } from '../server/src/modules/design-generation/application/ports/reference-processor';
import type { CampaignRequestedRole, CampaignThemeId } from '../server/src/modules/design-generation/domain/campaign/asset-state';
import { sha256Hex, type DesignImageMime, type DesignReferenceMetadataShape } from '../server/src/modules/design-generation/domain/media';

export const SYNTH_PROFILE: WorkerProfileCapabilities = Object.freeze({
  id: 'flux3-klein-int8-convrot-s2-4',
  workflowDigest: 'b94c8621cab328f51efd3c955c1805b09fd07380ce0d80fb9385f50906001a42',
  modelDigest: '00ac8c4abb7621dc8307dbf22f3e088267215967a2f8c7d1725caae40020432c',
  runtimeRevision: 'test-sim-revision-001',
  maxReferences: 2,
  maxConcurrency: 1,
  maxPromptBytes: 2800,
  maxReferenceBytes: 2_097_152,
  maxTotalReferenceBytes: 4_194_304,
  maxOutputBytes: 16_777_216,
  sizes: Object.freeze([Object.freeze({ width: 1024, height: 1024 })]),
  cancellation: 'QUEUED',
});

export async function makeSyntheticJpeg(r = 215, g = 195, b = 175, size = 256): Promise<Buffer> {
  return sharp({ create: { width: size, height: size, channels: 3, background: { r, g, b } } })
    .jpeg({ quality: 90 })
    .toBuffer();
}

export async function makeSyntheticPng1024(r = 180, g = 210, b = 225): Promise<Buffer> {
  return sharp({ create: { width: 1024, height: 1024, channels: 3, background: { r, g, b } } })
    .png()
    .toBuffer();
}

export function makeSyntheticProductContext(input: {
  readonly themeId: CampaignThemeId;
  readonly requestedRoles: readonly CampaignRequestedRole[];
  readonly productName?: string;
  readonly brand?: string;
  readonly generationId?: string;
}): Readonly<Record<string, unknown>> {
  const brand = input.brand ?? 'Solara Derm';
  const name = input.productName ?? 'Solara Calm Barrier Moisturizer';
  const settings = {
    themeId: input.themeId,
    requestedRoles: [...input.requestedRoles],
    includeContent: false,
    locale: 'vi-VN' as const,
    platform: 'instagram' as const,
    objective: 'awareness' as const,
  };
  const snap = designDigest({ brand, name, settings });
  return {
    generationId: input.generationId ?? `gen_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
    snapshotDigest: snap,
    visualProfileId: 'vp_solara_01',
    visualFacts: [],
    approvedFacts: [],
    settings,
    profile: {
      id: 'prof_solara_01',
      projectId: 'proj-1',
      productId: 'prd_solara_01',
      version: 1,
      status: 'approved',
      confirmedAt: '2026-12-16T00:00:00Z',
      facts: {
        brand,
        name,
        category: 'Skincare',
        productType: 'moisturizer jar',
        summary: 'Fragrance-free barrier cream moisturizer housed in a frosted pale-blue glass jar.',
        benefits: [],
        usps: [],
        ingredients: ['Ceramide NP', 'Panthenol'],
        claims: [],
        useCases: ['Daily facial moisturizer'],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'baseline',
        modelVersion: 'fixture',
        promptVersion: 'v1',
        configurationVersion: 'v1',
        inputDigest: snap,
        simulated: true,
        createdAt: '2026-12-16T00:00:00Z',
      },
    },
  };
}

export function makeReferenceMetadata(input: {
  readonly mediaId: string;
  readonly sha256: string;
  readonly roles: readonly ('FRONT' | 'ALTERNATE' | 'PACKAGING' | 'TEXTURE' | 'HUMAN_SCALE')[];
  readonly identityMatch?: 'MATCH' | 'UNKNOWN' | 'MISMATCH';
  readonly quality?: 'USABLE' | 'LIMITED' | 'UNUSABLE';
}): DesignReferenceMetadataShape {
  return {
    mediaId: input.mediaId,
    sha256: input.sha256,
    roles: [...input.roles],
    identityMatch: input.identityMatch ?? 'MATCH',
    quality: input.quality ?? 'USABLE',
    evidence: [],
  };
}

export class InMemoryDesignArtifactRepository implements DesignArtifactRepository {
  readonly rows = new Map<string, PersistedDesignArtifact & { readonly ownerUserId?: string }>();
  insertCount = 0;

  async recordReadyArtifact(input: NewDesignArtifactRecord): Promise<PersistedDesignArtifact> {
    this.insertCount++;
    const record: PersistedDesignArtifact & { readonly ownerUserId?: string } = {
      id: input.id,
      projectId: input.projectId,
      storageProvider: 'local',
      storageKey: input.storageKey,
      mime: input.mime,
      sizeBytes: input.sizeBytes,
      width: input.width ?? null,
      height: input.height ?? null,
      sha256: input.sha256,
      status: 'ready',
      metadata: input.metadata,
      createdAt: input.createdAt,
      ownerUserId: input.uploadedBy,
    };
    this.rows.set(input.id, record);
    return record;
  }

  async findOwnedArtifact(artifactId: string, ownerUserId: string): Promise<PersistedDesignArtifact | undefined> {
    const found = this.rows.get(artifactId);
    if (!found || found.ownerUserId !== ownerUserId) return undefined;
    return found;
  }

  async markArtifactDeleted(artifactId: string, ownerUserId: string): Promise<boolean> {
    const found = this.rows.get(artifactId);
    if (!found || found.ownerUserId !== ownerUserId) return false;
    this.rows.set(artifactId, { ...found, status: 'deleted' });
    return true;
  }
}

export class FakeProductMediaReader implements ProductMediaReader {
  private readonly items = new Map<string, AuthorizedProductMediaBytes & { readonly ownerUserId: string }>();

  register(input: {
    readonly ownerUserId: string;
    readonly projectId: string;
    readonly mediaId: string;
    readonly bytes: Buffer;
    readonly mime?: DesignImageMime;
  }): AuthorizedProductMediaBytes {
    const record: AuthorizedProductMediaBytes & { readonly ownerUserId: string } = {
      ownerUserId: input.ownerUserId,
      mediaId: input.mediaId,
      assetId: input.mediaId,
      projectId: input.projectId,
      mime: input.mime ?? 'image/jpeg',
      sha256: sha256Hex(input.bytes),
      sizeBytes: input.bytes.byteLength,
      bytes: input.bytes,
    };
    this.items.set(input.mediaId, record);
    return record;
  }

  async readOwnedMedia(input: {
    readonly ownerUserId: string;
    readonly projectId: string;
    readonly mediaId: string;
  }): Promise<AuthorizedProductMediaBytes | undefined> {
    const found = this.items.get(input.mediaId);
    if (!found || found.ownerUserId !== input.ownerUserId || found.projectId !== input.projectId) {
      return undefined;
    }
    return found;
  }
}

export interface FakeWorkerOverrides {
  readonly workerEpoch?: string;
  readonly pngBytes: Buffer;
  readonly onStage?: (input: StageReferenceInput) => Promise<WorkerStageReceipt | void>;
  readonly onSubmit?: (input: SubmitJobInput) => Promise<WorkerReceipt | void>;
  readonly onReplay?: (input: SubmitJobInput) => Promise<WorkerReceipt | void>;
  readonly onGetJob?: (input: JobLookupInput, calls: number) => Promise<WorkerJobStatus | void>;
  readonly onCancel?: (input: JobLookupInput) => Promise<WorkerJobStatus | void>;
  readonly onRetrieve?: (input: RetrieveOutputInput) => Promise<VerifiedGeneratedPng | void>;
}

export class FakeDesignWorker implements DesignWorker {
  workerEpoch: string;
  readonly submittedAttemptIds: string[] = [];
  readonly replayedAttemptIds: string[] = [];
  readonly getJobCalls = new Map<string, number>();
  readonly receipts = new Map<string, WorkerReceipt>();
  inFlightJobs = 0;
  maxObservedInFlight = 0;
  private readonly pngSha: string;

  constructor(private readonly opts: FakeWorkerOverrides) {
    this.workerEpoch = opts.workerEpoch ?? 'epoch_test_001';
    this.pngSha = sha256Hex(opts.pngBytes);
  }

  async health(): Promise<WorkerHealth> {
    return { protocol: 'design-worker.v1', ready: true, workerEpoch: this.workerEpoch };
  }

  async capabilities(): Promise<WorkerCapabilities> {
    return {
      protocol: 'design-worker.v1',
      ready: true,
      workerEpoch: this.workerEpoch,
      minimumReceiptRetentionSec: 86400,
      profiles: [SYNTH_PROFILE],
    };
  }

  async stageReference(input: StageReferenceInput): Promise<WorkerStageReceipt> {
    const custom = await this.opts.onStage?.(input);
    if (custom) return custom;
    return {
      protocol: 'design-worker.v1',
      attemptId: input.attemptId,
      workerEpoch: input.workerEpoch,
      staged: {
        slot: input.slot,
        stageId: `stg_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
        sha256: input.sha256,
        sizeBytes: input.bytes.byteLength,
        mime: input.mime,
      },
      stageExpiresAt: new Date(Date.now() + 600_000).toISOString(),
    };
  }

  private buildReceipt(input: SubmitJobInput): WorkerReceipt {
    const now = Date.now();
    const receipt: WorkerReceipt = {
      protocol: 'design-worker.v1',
      attemptId: input.request.attemptId,
      specDigest: input.request.specDigest,
      requestDigest: input.request.requestDigest,
      workerEpoch: input.workerEpoch,
      remoteId: `rem_${input.request.attemptId}`,
      acceptedAt: new Date(now).toISOString(),
      receiptExpiresAt: new Date(now + 86_400_000).toISOString(),
    };
    this.receipts.set(input.request.attemptId, receipt);
    return receipt;
  }

  async submitJob(input: SubmitJobInput): Promise<WorkerReceipt> {
    this.submittedAttemptIds.push(input.request.attemptId);
    this.inFlightJobs++;
    this.maxObservedInFlight = Math.max(this.maxObservedInFlight, this.inFlightJobs);
    const custom = await this.opts.onSubmit?.(input);
    if (custom) return custom;
    return this.buildReceipt(input);
  }

  async replaySameAttempt(input: SubmitJobInput): Promise<WorkerReceipt> {
    this.replayedAttemptIds.push(input.request.attemptId);
    const custom = await this.opts.onReplay?.(input);
    if (custom) return custom;
    return this.buildReceipt(input);
  }

  async getJob(input: JobLookupInput): Promise<WorkerJobStatus> {
    const count = (this.getJobCalls.get(input.attemptId) ?? 0) + 1;
    this.getJobCalls.set(input.attemptId, count);
    const custom = await this.opts.onGetJob?.(input, count);
    if (custom) {
      if (custom.state === 'SUCCEEDED' || custom.state === 'FAILED' || custom.state === 'CANCELLED') {
        this.inFlightJobs = Math.max(0, this.inFlightJobs - 1);
      }
      return custom;
    }
    const receipt = this.receipts.get(input.attemptId);
    if (!receipt) {
      throw Object.assign(new Error('Not found'), {
        code: 'WORKER_NOT_FOUND',
        remoteCode: 'WORKER_NOT_FOUND',
        httpStatus: 404,
        category: 'DEFINITIVE_REJECTION',
      });
    }
    if (count === 1) {
      return { receipt, state: 'RUNNING' };
    }
    this.inFlightJobs = Math.max(0, this.inFlightJobs - 1);
    return {
      receipt,
      state: 'SUCCEEDED',
      output: {
        id: `out_${input.attemptId}`,
        mime: 'image/png',
        sizeBytes: this.opts.pngBytes.byteLength,
        sha256: this.pngSha,
        width: 1024,
        height: 1024,
        downloadExpiresAt: new Date(Date.now() + 600_000).toISOString(),
        inferenceMs: 120,
      },
    };
  }

  async cancelJob(input: JobLookupInput): Promise<WorkerJobStatus> {
    const custom = await this.opts.onCancel?.(input);
    if (custom) return custom;
    const receipt = this.receipts.get(input.attemptId)!;
    this.inFlightJobs = Math.max(0, this.inFlightJobs - 1);
    return { receipt, state: 'CANCELLED' };
  }

  async retrieveOutput(input: RetrieveOutputInput): Promise<VerifiedGeneratedPng> {
    const custom = await this.opts.onRetrieve?.(input);
    if (custom) return custom;
    return {
      bytes: this.opts.pngBytes,
      mime: 'image/png',
      width: 1024,
      height: 1024,
      sizeBytes: this.opts.pngBytes.byteLength,
      sha256: this.pngSha,
    };
  }
}
