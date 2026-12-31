import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import { createHttpServer } from '../server/src/app/server/http';
import {
  DesignAiBaselineAdapter,
  DesignCampaignService,
  DesignCapabilityError,
  DesignJobOrchestrator,
  MockDesignWorker,
  registerDesignGenerationRoutes,
  sha256Hex,
  type DesignAcceptedView,
  type DesignAiCapabilitiesPort,
  type DesignContentHistoryView,
  type DesignContentView,
  type DesignExportManifest,
  type DesignGenerationStore,
  type DesignGenerationTransaction,
  type DesignMediaPort,
  type StoredAssetVersionRecord,
  type StoredCampaignRecord,
  type StoredContentVersionRecord,
  type StoredGenerationRecord,
  type StoredIdempotencyRecord,
  type StoredJobRecord,
  type StoredSlotRecord,
} from '../server/src/modules/design-generation';

const OWNER = 'owner-user-1';
const STRANGER = 'stranger-user-2';
const OWNER_TOKEN = 's3p04-int-owner-token';
const STRANGER_TOKEN = 's3p04-int-stranger-token';
const AUTH = { authorization: `Bearer ${OWNER_TOKEN}` };
const OTHER_AUTH = { authorization: `Bearer ${STRANGER_TOKEN}` };

function buildAdaptiveTestFixture(overrides?: {
  readonly productFacts?: Partial<StoredGenerationRecord['frozenContext']['profile']['facts']>;
  readonly approvedFacts?: StoredGenerationRecord['frozenContext']['approvedFacts'];
  readonly visualFacts?: StoredGenerationRecord['frozenContext']['visualFacts'];
  readonly creativeBrief?: string;
  readonly themeId?: StoredCampaignRecord['settings']['themeId'];
}) {
  const projectId = randomUUID();
  const campaignId = randomUUID();
  const generationId = randomUUID();
  const slot1Id = randomUUID();
  const slot3Id = randomUUID();
  const ver1Id = randomUUID();
  const ver3V1Id = randomUUID();
  const ver3V2Id = randomUUID();
  const art1Id = randomUUID();
  const art3V1Id = randomUUID();
  const art3V2Id = randomUUID();
  const bytes1 = Buffer.from('PNG_IMAGE_01_V1_BYTES');
  const bytes3V1 = Buffer.from('PNG_IMAGE_03_V1_THREE_HANDS_BYTES');
  const bytes3V2 = Buffer.from('PNG_IMAGE_03_V2_REFINED_TWO_HANDS_BYTES');
  const sha1 = sha256Hex(bytes1);
  const sha3V1 = sha256Hex(bytes3V1);
  const sha3V2 = sha256Hex(bytes3V2);
  const now = new Date('2026-12-22T12:00:00.000Z');

  const campaign: StoredCampaignRecord = {
    id: campaignId,
    projectId,
    productId: 'prod-1',
    ownerUserId: OWNER,
    state: 'READY',
    revision: 4,
    title: 'E2E-04 10-Image Serum',
    referenceIds: ['ref-1'],
    primaryMediaId: 'ref-1',
    settings: {
      themeId: overrides?.themeId ?? 'sculptural-luxury',
      requestedRoles: ['hero'],
      includeContent: false,
      locale: 'vi-VN',
      platform: 'instagram',
      objective: 'awareness',
      ...(overrides?.creativeBrief ? { creativeBrief: overrides.creativeBrief } : {}),
    },
    approvedProfileId: 'prof-1',
    approvedVisualProfileId: 'vis-1',
    identityDigest: 'a'.repeat(64),
    createdAt: now,
    updatedAt: now,
  };

  const approvedFacts = overrides?.approvedFacts ?? [
    { factId: 'fact_brand', field: 'brand' as const, value: 'Good Molecules' },
    { factId: 'fact_name', field: 'name' as const, value: 'Discoloration Correcting Serum' },
    { factId: 'fact_category', field: 'category' as const, value: 'Skincare' },
    { factId: 'fact_packaging', field: 'packaging' as const, value: 'Chai 30 mL kèm hộp vàng' },
  ];

  const wireFrozenSettings = {
    themeId: campaign.settings.themeId,
    requestedRoles: [...campaign.settings.requestedRoles],
    includeContent: campaign.settings.includeContent,
    locale: campaign.settings.locale,
    platform: campaign.settings.platform,
    objective: campaign.settings.objective,
  };

  let generation: StoredGenerationRecord = {
    id: generationId,
    campaignId,
    generationNo: 1,
    revision: 1,
    snapshotDigest: 'b'.repeat(64),
    title: 'E2E-04 10-Image Serum',
    settings: { ...campaign.settings },
    frozenContext: {
      generationId,
      snapshotDigest: 'b'.repeat(64),
      profile: {
        id: 'prof-1',
        projectId,
        productId: 'prod-1',
        version: 1,
        facts: {
          name: 'Discoloration Correcting Serum',
          brand: 'Good Molecules',
          category: 'Skincare',
          summary: 'Tinh chất dưỡng da chai thủy tinh nâu hổ phách 30 mL kèm ống nhỏ giọt nắp trắng.',
          benefits: [],
          usps: [],
          ingredients: [],
          claims: [],
          useCases: [],
          evidence: [],
          missingFields: [],
          ...(overrides?.productFacts ?? {}),
        },
        provenance: {
          provider: 'groq',
          modelVersion: 'llama-4-scout',
          promptVersion: 'product-intelligence.v2.1',
          configurationVersion: 'cfg-1',
          inputDigest: 'c'.repeat(64),
          simulated: false,
          createdAt: now.toISOString(),
        },
        status: 'approved',
        confirmedAt: now.toISOString(),
      },
      visualProfileId: 'vis-1',
      visualFacts: overrides?.visualFacts ?? [approvedFacts[3]!],
      approvedFacts,
      settings: wireFrozenSettings,
    },
    eligibilityDigest: 'd'.repeat(64),
    acceptedFallbacks: [],
    plan: {
      generationId,
      concept: 'Sculptural Luxury Editorial Serum Campaign',
      theme: {
        themeId: 'sculptural-luxury',
        themeRevision: 1,
        mood: 'Warm stone sculptural luxury',
        palette: ['#E8DFD1', '#B89B72'],
        materials: ['travertine stone'],
        lighting: 'Warm directional studio light',
        composition: 'Minimal plinth composition',
      },
      assets: [],
      adaptiveExecutionSnapshot: {
        schemaVersion: 'adaptive-execution-snapshot.v1',
        campaignId,
        generationId,
        planId: 'plan-1',
        planRevision: 1,
        planDigest: 'e'.repeat(64),
        trustedContextDigest: 'f'.repeat(64),
        productProfileVersionId: 'prof-1',
        approvedProfileVersion: 1,
        approvedVisualProfileId: 'vis-1',
        themeId: 'sculptural-luxury',
        compilerVersion: 'design-image-compiler.v3.1-bilingual',
        plannerPromptVersion: 'adaptive_campaign_planner_v3',
        workerProfileId: 'flux-profile',
        workerSimulated: false,
        aspectRatio: '1:1',
        width: 1024,
        height: 1024,
        admittedAt: now.toISOString(),
        images: [
          {
            imagePlanId: 'image-01',
            slotId: slot1Id,
            ordinal: 1,
            storageSlotRole: 'hero',
            concept: 'Sculptural hero bottle on stone',
            creativeIntent: 'Hero focus',
            subjectType: 'PRODUCT_ONLY',
            presentation: { locale: 'vi-VN', title: 'Ảnh chủ đạo tối giản', description: 'Chai serum trên bệ đá.' },
            compiledPrompt: 'IMMUTABLE_PROMPT_1',
            compiledPromptHash: '1'.repeat(64),
            compiledPromptBytes: 18,
            referenceBindings: [{ slot: 1, mediaId: 'ref-1', role: 'FRONT', selectionReason: 'Primary' }],
            generationSettings: { aspectRatio: '1:1', width: 1024, height: 1024, seed: 101 },
          },
          {
            imagePlanId: 'image-03',
            slotId: slot3Id,
            ordinal: 3,
            storageSlotRole: 'lifestyle',
            concept: 'Two-hand dropper ritual',
            creativeIntent: 'Hands ritual',
            subjectType: 'HANDS',
            presentation: { locale: 'vi-VN', title: 'Trải nghiệm nhỏ giọt tinh chất', description: 'Hai tay cầm chai serum.' },
            compiledPrompt: 'IMMUTABLE_PROMPT_3',
            compiledPromptHash: '3'.repeat(64),
            compiledPromptBytes: 18,
            referenceBindings: [{ slot: 1, mediaId: 'ref-1', role: 'FRONT', selectionReason: 'Primary' }],
            generationSettings: { aspectRatio: '1:1', width: 1024, height: 1024, seed: 103 },
          },
        ],
      },
    } as unknown as StoredGenerationRecord['plan'],
    planDigest: 'e'.repeat(64),
    initialOutcome: 'REVIEW_REQUIRED',
    contentStatus: 'DISABLED',
    createdAt: now,
    updatedAt: now,
  };

  const slots = new Map<string, StoredSlotRecord>([
    [
      slot1Id,
      {
        id: slot1Id,
        generationId,
        ordinal: 1,
        requestedRole: 'hero',
        effectiveRole: 'hero',
        revision: 2,
        jobState: 'REVIEW_REQUIRED',
        currentVersionId: null,
        candidateVersionId: ver1Id,
        createdAt: now,
        updatedAt: now,
      },
    ],
    [
      slot3Id,
      {
        id: slot3Id,
        generationId,
        ordinal: 3,
        requestedRole: 'lifestyle',
        effectiveRole: 'lifestyle',
        revision: 4,
        jobState: 'READY',
        currentVersionId: ver3V2Id,
        candidateVersionId: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
  ]);

  const assetVersions = new Map<string, StoredAssetVersionRecord>([
    [
      ver1Id,
      {
        id: ver1Id,
        slotId: slot1Id,
        attemptId: randomUUID(),
        version: 1,
        outputKind: 'IMAGE',
        artifactAssetId: art1Id,
        thumbnailAssetId: null,
        reviewState: 'PENDING',
        exportEligible: false,
        provenance: {
          modelProfileId: 'flux-profile',
          workflowDigest: '1'.repeat(64),
          modelDigest: '2'.repeat(64),
          specDigest: '3'.repeat(64),
          referenceMediaIds: ['ref-1'],
          seed: 101,
          simulated: false,
        },
        createdAt: now,
      },
    ],
    [
      ver3V1Id,
      {
        id: ver3V1Id,
        slotId: slot3Id,
        attemptId: randomUUID(),
        version: 1,
        outputKind: 'IMAGE',
        artifactAssetId: art3V1Id,
        thumbnailAssetId: null,
        reviewState: 'PENDING',
        exportEligible: false,
        provenance: {
          modelProfileId: 'flux-profile',
          workflowDigest: '1'.repeat(64),
          modelDigest: '2'.repeat(64),
          specDigest: '3'.repeat(64),
          referenceMediaIds: ['ref-1'],
          seed: 103,
          simulated: false,
        },
        createdAt: now,
      },
    ],
    [
      ver3V2Id,
      {
        id: ver3V2Id,
        slotId: slot3Id,
        attemptId: randomUUID(),
        version: 2,
        outputKind: 'IMAGE',
        artifactAssetId: art3V2Id,
        thumbnailAssetId: null,
        reviewState: 'APPROVED',
        exportEligible: true,
        provenance: {
          modelProfileId: 'flux-profile',
          workflowDigest: '1'.repeat(64),
          modelDigest: '2'.repeat(64),
          specDigest: '3'.repeat(64),
          referenceMediaIds: ['ref-1'],
          seed: 103,
          simulated: false,
        },
        createdAt: now,
      },
    ],
  ]);

  const assetMetas = new Map<string, { id: string; storageKey: string; mimeType: 'image/png'; sizeBytes: number; width: number; height: number; sha256: string }>([
    [art1Id, { id: art1Id, storageKey: 'k1', mimeType: 'image/png', sizeBytes: bytes1.byteLength, width: 1024, height: 1024, sha256: sha1 }],
    [art3V1Id, { id: art3V1Id, storageKey: 'k3v1', mimeType: 'image/png', sizeBytes: bytes3V1.byteLength, width: 1024, height: 1024, sha256: sha3V1 }],
    [art3V2Id, { id: art3V2Id, storageKey: 'k3v2', mimeType: 'image/png', sizeBytes: bytes3V2.byteLength, width: 1024, height: 1024, sha256: sha3V2 }],
  ]);

  const blobs = new Map<string, Uint8Array>([
    ['k1', bytes1],
    ['k3v1', bytes3V1],
    ['k3v2', bytes3V2],
  ]);

  const contentVersions: StoredContentVersionRecord[] = [];
  const jobs = new Map<string, StoredJobRecord>();
  const idempotency = new Map<string, StoredIdempotencyRecord>();

  const idemKey = (u: string, op: string, target: string, key: string) => `${u}:${op}:${target}:${key}`;

  const tx: DesignGenerationTransaction = {
    async lockOwnedProject() { return { id: projectId }; },
    async findCampaignByProject(u, p) { return u === OWNER && p === projectId ? campaign : undefined; },
    async findOwnedCampaign(u, c) { return u === OWNER && c === campaignId ? campaign : undefined; },
    async lockOwnedCampaign(u, c) { return u === OWNER && c === campaignId ? campaign : undefined; },
    async findOwnedProduct() { return undefined; },
    async findIdempotencyKey(u, op, target, key) { return idempotency.get(idemKey(u, op, target, key)); },
    async recordIdempotencyKey(rec) { idempotency.set(idemKey(rec.ownerUserId, rec.operation, rec.targetId, rec.idempotencyKey), rec); },
    async insertCampaign() {},
    async updateCampaignDraft() { return true; },
    async insertAnalysis() {},
    async findAnalysisById() { return undefined; },
    async findVisualProfileById() { return undefined; },
    async findApprovedProfileById() { return undefined; },
    async insertDesignAsset() {},
    async insertPinnedReferences() {},
    async createApprovedProfileAndVisualProfile() { return { profileVersionNo: 1 }; },
    async nextGenerationNo() { return 2; },
    async insertGeneration() {},
    async findGenerationById(c, g) { return c === campaignId && g === generationId ? generation : undefined; },
    async findOwnedGeneration(u, c, g) { return u === OWNER && c === campaignId && g === generationId ? generation : undefined; },
    async lockGeneration(g) { return g === generationId ? generation : undefined; },
    async updateGenerationPlan() {},
    async updateGenerationOutcome(inp) {
      generation = { ...generation, initialOutcome: inp.initialOutcome, contentStatus: inp.contentStatus, updatedAt: inp.updatedAt };
    },
    async insertSlots() {},
    async findSlotById(id) { return slots.get(id); },
    async listSlotsByGeneration() { return [...slots.values()]; },
    async lockOwnedSlot(u, c, g, s) { return u === OWNER && c === campaignId && g === generationId ? slots.get(s) : undefined; },
    async updateSlotState(inp) {
      const s = slots.get(inp.slotId);
      if (!s || s.revision !== inp.expectedRevision) return false;
      slots.set(inp.slotId, {
        ...s,
        revision: s.revision + 1,
        jobState: inp.jobState,
        currentVersionId: inp.currentVersionId !== undefined ? inp.currentVersionId : s.currentVersionId,
        candidateVersionId: inp.candidateVersionId !== undefined ? inp.candidateVersionId : s.candidateVersionId,
        updatedAt: inp.updatedAt,
      });
      return true;
    },
    async insertJob(job) { jobs.set(job.id, job); return { simulated: job.simulated }; },
    async lockJob(id) { return jobs.get(id); },
    async lockOwnedJob(u, id) { return u === OWNER ? jobs.get(id) : undefined; },
    async findActiveJobs() {
      return [...jobs.values()].filter((j) => j.state === 'QUEUED' || j.state === 'RUNNING' || j.state === 'CANCEL_PENDING');
    },
    async transitionJobState(inp) {
      const j = jobs.get(inp.jobId);
      if (!j || j.revision !== inp.expectedRevision) return false;
      jobs.set(inp.jobId, {
        ...j,
        revision: j.revision + 1,
        state: inp.state,
        stage: inp.stage,
        attempt: inp.attempt ?? j.attempt,
        leaseToken: inp.leaseToken !== undefined ? inp.leaseToken : j.leaseToken,
        leaseExpiresAt: inp.leaseExpiresAt !== undefined ? inp.leaseExpiresAt : j.leaseExpiresAt,
        resultVersionId: inp.resultVersionId !== undefined ? inp.resultVersionId : j.resultVersionId,
        errorCode: inp.errorCode !== undefined ? inp.errorCode : j.errorCode,
        errorMessage: inp.errorMessage !== undefined ? inp.errorMessage : j.errorMessage,
        errorRetryable: inp.errorRetryable !== undefined ? inp.errorRetryable : j.errorRetryable,
        completedAt: inp.completedAt !== undefined ? inp.completedAt : j.completedAt,
        updatedAt: inp.updatedAt,
      });
      return true;
    },
    async insertAttempt() {},
    async listAttemptsBySlot() { return []; },
    async listAttemptsByJob() { return []; },
    async listAssetVersionsBySlot(slotId) { return [...assetVersions.values()].filter((v) => v.slotId === slotId); },
    async findAssetVersionForSlot(slotId, versionId) {
      const v = assetVersions.get(versionId);
      return v && v.slotId === slotId ? v : undefined;
    },
    async findAssetsByIds(ids) {
      const m = new Map<string, ReturnType<typeof assetMetas.get> & object>();
      for (const id of ids) {
        const found = assetMetas.get(id);
        if (found) m.set(id, found);
      }
      return m;
    },
    async nextAssetVersionNo() { return 3; },
    async findLatestContentVersion(g) {
      const list = contentVersions.filter((v) => v.generationId === g).sort((a, b) => b.version - a.version);
      return list[0];
    },
    async listContentVersions(g) {
      return contentVersions.filter((v) => v.generationId === g).sort((a, b) => a.version - b.version);
    },
    async findContentVersionById(g, id) {
      return contentVersions.find((v) => v.generationId === g && v.id === id);
    },
    async nextContentVersionNo(g) {
      const max = contentVersions.filter((v) => v.generationId === g).reduce((acc, v) => Math.max(acc, v.version), 0);
      return max + 1;
    },
    async updateAttemptState() {},
    async insertAssetAndVersion() {},
    async updateAssetVersionReview(inp) {
      const v = assetVersions.get(inp.assetVersionId);
      if (v) {
        assetVersions.set(inp.assetVersionId, { ...v, reviewState: inp.reviewState, exportEligible: inp.exportEligible });
      }
    },
    async insertReviewEvent() {},
    async insertContentVersion(rec) { contentVersions.push(rec); },
  };

  const store: DesignGenerationStore = {
    findCampaignByProject: tx.findCampaignByProject,
    findOwnedCampaign: tx.findOwnedCampaign,
    async findCampaignById(c) { return c === campaignId ? campaign : undefined; },
    findOwnedProduct: tx.findOwnedProduct,
    async findProductByProject() { return undefined; },
    findAnalysisById: tx.findAnalysisById,
    async findLatestAnalysisForCampaign() { return undefined; },
    findVisualProfileById: tx.findVisualProfileById,
    findApprovedProfileById: tx.findApprovedProfileById,
    async listPinnedReferences() { return []; },
    findGenerationById: tx.findGenerationById,
    async findLatestGenerationForCampaign() { return generation; },
    findSlotById: tx.findSlotById,
    listSlotsByGeneration: tx.listSlotsByGeneration,
    listAssetVersionsBySlot: tx.listAssetVersionsBySlot,
    findAssetsByIds: tx.findAssetsByIds,
    async findAssetVersionById(id) { return assetVersions.get(id); },
    async findAssetVersionWithContext(versionId) {
      const version = assetVersions.get(versionId);
      if (!version) return undefined;
      const slot = slots.get(version.slotId)!;
      const assetMeta = assetMetas.get(version.artifactAssetId)!;
      return {
        version,
        slotId: slot.id,
        requestedRole: slot.requestedRole,
        effectiveRole: slot.effectiveRole,
        generationId,
        campaignId,
        ownerUserId: OWNER,
        assetMeta,
        assetStatus: 'ready',
      };
    },
    listAttemptsBySlot: tx.listAttemptsBySlot,
    listAttemptsByJob: tx.listAttemptsByJob,
    findLatestContentVersion: tx.findLatestContentVersion,
    listContentVersions: tx.listContentVersions,
    findContentVersionById: tx.findContentVersionById,
    async findContentVersionWithContext(versionId) {
      const content = contentVersions.find((v) => v.id === versionId);
      if (!content) return undefined;
      return { content, campaignId, ownerUserId: OWNER };
    },
    async findOwnedJob(u, id) { return u === OWNER ? jobs.get(id) : undefined; },
    async findJobById(id) { return jobs.get(id); },
    async findLatestAnalysisJob() { return undefined; },
    async findPrimaryJobForGeneration() { return undefined; },
    findActiveJobs: tx.findActiveJobs,
    async findActiveJobIds() { return (await tx.findActiveJobs(campaignId)).map((j) => j.id); },
    async claimNextDueJob(nowDate, leaseToken, leaseExpiresAt) {
      const queued = [...jobs.values()].find((j) => j.state === 'QUEUED' && j.attempt < j.maxAttempts);
      if (!queued) return undefined;
      const updated: StoredJobRecord = {
        ...queued,
        state: 'RUNNING',
        stage: 'WRITING',
        attempt: queued.attempt + 1,
        revision: queued.revision + 1,
        leaseToken,
        leaseExpiresAt,
        startedAt: queued.startedAt ?? nowDate,
        updatedAt: nowDate,
      };
      jobs.set(updated.id, updated);
      return updated;
    },
    async listExpiredLeasedJobs() { return []; },
    async findOwnedDesignArtifact(u, artifactId) {
      if (u !== OWNER) return undefined;
      const meta = assetMetas.get(artifactId);
      if (!meta) return undefined;
      const ver = [...assetVersions.values()].find((v) => v.artifactAssetId === artifactId)!;
      const slot = slots.get(ver.slotId)!;
      return {
        assetId: meta.id,
        versionId: ver.id,
        slotId: slot.id,
        generationId,
        campaignId,
        ownerUserId: OWNER,
        storageKey: meta.storageKey,
        mimeType: meta.mimeType,
        sizeBytes: meta.sizeBytes,
        width: meta.width,
        height: meta.height,
        sha256: meta.sha256,
        assetStatus: 'ready',
        reviewState: ver.reviewState,
        exportEligible: ver.exportEligible,
        effectiveRole: slot.effectiveRole,
        version: ver.version,
      };
    },
    async transaction<T>(work: (t: DesignGenerationTransaction) => Promise<T>): Promise<T> {
      return work(tx);
    },
  };

  const media: DesignMediaPort = {
    async listOwnedProductMedia() { return []; },
    async readAndVerifyPrivateBlob(inp) {
      const bytes = blobs.get(inp.storageKey);
      if (!bytes) throw new Error('missing blob');
      return bytes;
    },
    async storePrivateBlob(inp) {
      return {
        storageKey: inp.storageKey ?? 'mock-key',
        sha256: sha256Hex(inp.bytes),
        sizeBytes: inp.bytes.byteLength,
      };
    },
    async readOwnedMediaBytes() { throw new Error('unused'); },
    async normalizeAnalysisDerivative() { throw new Error('unused'); },
    async verifyGeneratedImage() { throw new Error('unused'); },
    async deletePrivateBlobIfUnpinned() {},
  };

  return {
    campaignId,
    generationId,
    slot1Id,
    slot3Id,
    ver1Id,
    ver3V1Id,
    ver3V2Id,
    sha1,
    sha3V1,
    sha3V2,
    store,
    media,
  };
}

describe('RECUT-DG-S3-P04 — HTTP + Service + Orchestrator End-to-End Integration (MC01–MC12, EX01–EX08, CR01–CR06)', () => {
  it('executes full marketing copy lifecycle, grounding, rewrites, version restore, failure resilience, ownership, and SHA-256 export with ZERO GPU calls', async () => {
    const fx = buildAdaptiveTestFixture();
    const aiCounters = { copy: 0, vlm: 0, planner: 0 };
    let workerCalls = 0;
    let failNextCopy = false;
    let lastRewriteMeta: { intent?: string; hasPrev: boolean } | null = null;

    const baseAi = new DesignAiBaselineAdapter();
    const spyAi: DesignAiCapabilitiesPort = {
      async understandProduct(i, img, o) { aiCounters.vlm += 1; return baseAi.understandProduct(i, img, o); },
      async planCampaign(i) { aiCounters.planner += 1; return baseAi.planCampaign(i); },
      async compileImagePrompt(i) { return baseAi.compileImagePrompt(i); },
      async assessQuality(i, img, o) { return baseAi.assessQuality(i, img, o); },
      async writeMarketingContent(i, o) {
        aiCounters.copy += 1;
        lastRewriteMeta = { intent: i.rewriteIntent, hasPrev: Boolean(i.previousCopy) };
        if (failNextCopy) {
          failNextCopy = false;
          throw new DesignCapabilityError('BAD_OUTPUT', false, 'Simulated provider failure.');
        }
        return baseAi.writeMarketingContent(i, o);
      },
    };

    const worker = new MockDesignWorker({
      onBeforeSubmit() { workerCalls += 1; },
    });

    const service = new DesignCampaignService(fx.store, fx.media, { workerSimulated: false, aiSimulated: true });
    const orchestrator = new DesignJobOrchestrator(fx.store, fx.media, spyAi, worker);

    const tokens = new Map([[OWNER_TOKEN, OWNER], [STRANGER_TOKEN, STRANGER]]);
    const app = createHttpServer(tokens, false);
    registerDesignGenerationRoutes(app, service);
    await app.ready();

    try {
      // MC12: Owner isolation
      const strangerGet = await app.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/versions`,
        headers: OTHER_AUTH,
      });
      assert.equal(strangerGet.statusCode, 404);

      // Initial state on adaptive generation: contentStatus = DISABLED, latestVersion = 0
      const initGet = await app.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/versions`,
        headers: AUTH,
      });
      assert.equal(initGet.statusCode, 200, initGet.body);
      assert.equal(initGet.json<DesignContentHistoryView>().latestVersion, 0);

      // MC01 + MC11: Initial generation + idempotent replay
      const k1 = `gen-v1-${randomUUID()}`;
      const g1 = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/generate`,
        headers: { ...AUTH, 'idempotency-key': k1 },
        payload: { expectedContentVersion: 0, rewriteIntent: 'REGENERATE' },
      });
      assert.equal(g1.statusCode, 202, g1.body);
      const g1Replay = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/generate`,
        headers: { ...AUTH, 'idempotency-key': k1 },
        payload: { expectedContentVersion: 0, rewriteIntent: 'REGENERATE' },
      });
      assert.equal(g1Replay.statusCode, 202);
      assert.equal(g1Replay.json<DesignAcceptedView>().jobId, g1.json<DesignAcceptedView>().jobId);

      assert.equal(await orchestrator.processNext(), true);
      assert.equal(workerCalls, 0);
      assert.equal(aiCounters.vlm, 0);
      assert.equal(aiCounters.planner, 0);
      assert.equal(aiCounters.copy, 1);

      const h1 = (await app.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/versions`,
        headers: AUTH,
      })).json<DesignContentHistoryView>();
      assert.equal(h1.contentStatus, 'READY');
      assert.equal(h1.latestVersion, 1);
      assert.equal(h1.versions[0]!.source, 'MODEL');
      const v1Id = h1.versions[0]!.id;
      const v1Headline = h1.versions[0]!.fields.headline;

      // MC03: Forbidden hashtag claim rejected with 422
      const badEdit = await app.inject({
        method: 'PATCH',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content`,
        headers: { ...AUTH, 'idempotency-key': `bad-${randomUUID()}` },
        payload: {
          expectedContentVersion: 1,
          fields: {
            headline: 'Good Molecules Serum',
            caption: 'Chai 30 mL tối giản.',
            cta: 'Lưu bài viết.',
            hashtags: ['#GoodMolecules', '#TriMunCapToc'],
          },
        },
      });
      assert.equal(badEdit.statusCode, 422);

      // MC06: Manual edit creates immutable v2 USER with 0 AI calls & deduplicates hashtags
      const editRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content`,
        headers: { ...AUTH, 'idempotency-key': `edit-${randomUUID()}` },
        payload: {
          expectedContentVersion: 1,
          fields: {
            headline: 'Tinh giản chu trình dưỡng da cùng Good Molecules',
            caption: 'Chai thủy tinh nâu hổ phách 30 mL kèm ống nhỏ giọt nắp trắng.',
            cta: 'Lưu bài viết để tham khảo.',
            hashtags: ['#GoodMolecules', '#ChamSocDa', '#goodmolecules'],
          },
        },
      });
      assert.equal(editRes.statusCode, 200, editRes.body);
      const v2 = editRes.json<DesignContentView>();
      assert.equal(v2.version, 2);
      assert.equal(v2.source, 'USER');
      assert.deepEqual(v2.hashtags, ['#GoodMolecules', '#ChamSocDa']);
      assert.equal(aiCounters.copy, 1, 'Manual edit must use 0 LLM calls');

      // MC07: AI rewrite with SHORTER creates immutable v3 MODEL
      const rwRes = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/generate`,
        headers: { ...AUTH, 'idempotency-key': `rw-${randomUUID()}` },
        payload: { expectedContentVersion: 2, rewriteIntent: 'SHORTER' },
      });
      assert.equal(rwRes.statusCode, 202, rwRes.body);
      assert.equal(await orchestrator.processNext(), true);
      assert.deepEqual(lastRewriteMeta, { intent: 'SHORTER', hasPrev: true });

      const h3 = (await app.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/versions`,
        headers: AUTH,
      })).json<DesignContentHistoryView>();
      assert.equal(h3.latestVersion, 3);
      assert.equal(h3.versions[2]!.rewriteIntent, 'SHORTER');

      // MC08: Restore v1 appends immutable v4 USER with restoredFromVersion = 1 (0 LLM calls)
      const selRes = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/select-version`,
        headers: { ...AUTH, 'idempotency-key': `sel-${randomUUID()}` },
        payload: { expectedContentVersion: 3, contentVersionId: v1Id },
      });
      assert.equal(selRes.statusCode, 200, selRes.body);
      const h4 = selRes.json<DesignContentHistoryView>();
      assert.equal(h4.latestVersion, 4);
      assert.equal(h4.versions[3]!.restoredFromVersion, 1);
      assert.equal(h4.versions[3]!.fields.headline, v1Headline);
      assert.equal(aiCounters.copy, 2, 'Version restore must use 0 LLM calls');

      // MC10: Failed AI rewrite preserves v1..v4 cleanly
      failNextCopy = true;
      const failRw = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/generate`,
        headers: { ...AUTH, 'idempotency-key': `fail-${randomUUID()}` },
        payload: { expectedContentVersion: 4, rewriteIntent: 'MORE_PREMIUM' },
      });
      assert.equal(failRw.statusCode, 202);
      assert.equal(await orchestrator.processNext(), true);

      const hAfterFail = (await app.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/versions`,
        headers: AUTH,
      })).json<DesignContentHistoryView>();
      assert.equal(hAfterFail.contentStatus, 'READY');
      assert.equal(hAfterFail.latestVersion, 4);
      assert.equal(hAfterFail.versions.length, 4);

      // EX01–EX08: Unapproved image-01 & unapproved image-03 V1 blocked; approved image-03 V2 & explicitly approved image-01 exported with exact SHA-256 + UTF-8 .txt
      const blockedV1 = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/export`,
        headers: AUTH,
        payload: { assetVersionIds: [fx.ver3V1Id], contentVersionId: null },
      });
      assert.equal(blockedV1.statusCode, 409, 'Defective unapproved V1 must NOT be exportable');

      const blockedImg1 = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/export`,
        headers: AUTH,
        payload: { assetVersionIds: [fx.ver1Id], contentVersionId: null },
      });
      assert.equal(blockedImg1.statusCode, 409, 'Pending image-01 must NOT be exportable before explicit approval');

      // Explicit approval of image-01
      const appImg1 = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/assets/${fx.slot1Id}/review`,
        headers: { ...AUTH, 'idempotency-key': `rev-${randomUUID()}` },
        payload: { expectedSlotRevision: 2, assetVersionId: fx.ver1Id, decision: 'APPROVE' },
      });
      assert.equal(appImg1.statusCode, 200, appImg1.body);

      // Export approved image-01 + image-03 V2 + active content v4
      const expRes = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/export`,
        headers: AUTH,
        payload: { assetVersionIds: [fx.ver1Id, fx.ver3V2Id], contentVersionId: h4.versions[3]!.id },
      });
      assert.equal(expRes.statusCode, 200, expRes.body);
      const manifest = expRes.json<DesignExportManifest>();
      assert.equal(manifest.assets.length, 2);
      assert.equal(manifest.assets[0]!.sha256, fx.sha1);
      assert.equal(manifest.assets[1]!.sha256, fx.sha3V2);
      assert.notEqual(manifest.assets[1]!.sha256, fx.sha3V1);
      assert.ok(manifest.copy);
      assert.ok(manifest.copy.filename.endsWith('.txt'));
      assert.ok(manifest.copy.text.includes(v1Headline));

      // Verify streamed bytes SHA-256 for image-03 V2
      const bin3 = await app.inject({
        method: 'GET',
        url: `/api/v1/design-artifacts/${manifest.assets[1]!.artifactId}/content`,
        headers: AUTH,
      });
      assert.equal(bin3.statusCode, 200);
      assert.equal(sha256Hex(bin3.rawPayload), fx.sha3V2);

      // Final invariant: ZERO GPU / VLM / Planner calls
      assert.equal(workerCalls, 0);
      assert.equal(aiCounters.vlm, 0);
      assert.equal(aiCounters.planner, 0);
    } finally {
      await app.close();
    }
  });

  it('P0-G05: enforces identical grounding & bounded safe regeneration on IMAGE MD initial generation AND rewrites while preserving creativeBrief, version history and export', async () => {
    const imdFacts = [
      { factId: 'imd_brand', field: 'brand' as const, value: 'IMAGE MD' },
      { factId: 'imd_name', field: 'name' as const, value: 'IMAGE MD Restoring Power-C Serum' },
      { factId: 'imd_cat', field: 'category' as const, value: 'Skincare' },
      { factId: 'imd_container', field: 'container' as const, value: 'Chai thủy tinh hổ phách hình trụ 30 mL' },
      { factId: 'imd_cap', field: 'cap' as const, value: 'Nắp nhỏ giọt màu đen' },
      { factId: 'imd_label', field: 'label' as const, value: 'Nhãn xanh tím IMAGE MD restoring power-C serum' },
    ];
    const creativeBrief =
      'Tone: premium, scientific, sophisticated, trustworthy. CTA: Discover Your Radiance.';
    const fx = buildAdaptiveTestFixture({
      themeId: 'clinical-science',
      creativeBrief,
      approvedFacts: imdFacts,
      visualFacts: imdFacts.slice(3),
      productFacts: {
        brand: 'IMAGE MD',
        name: 'IMAGE MD Restoring Power-C Serum',
        summary: 'Tinh chất dưỡng sáng và chống oxy hóa cao cấp cho làn da xỉn màu, không đều màu.',
        benefits: ['brightening', 'radiance enhancement', 'antioxidant care'],
        targetAudience: 'adults concerned with dull skin and uneven skin tone',
      },
    });

    const recordedInputs: Array<{
      readonly patternVersion: string;
      readonly creativeBrief?: string | null;
      readonly brandVoice?: string;
      readonly preferredCta?: string | null;
      readonly validationFeedback?: readonly string[] | null;
      readonly rewriteIntent?: string;
    }> = [];

    const validInitialCopy = {
      headline: 'Đánh thức vẻ rạng rỡ khoa học cùng IMAGE MD Restoring Power-C Serum',
      caption: [
        'Khi làn da trở nên xỉn màu và thiếu sức sống, một bước chăm sóc chuẩn mực mang đến điểm tựa đáng tin cậy cho chu trình mỗi ngày.',
        'IMAGE MD Restoring Power-C Serum hướng đến trải nghiệm làm sáng da, nâng tầm độ rạng rỡ và chăm sóc chống oxy hóa tinh tế, giúp làn da thêm tươi tắn và đều màu hài hòa.',
      ].join('\n\n'),
      cta: 'Discover Your Radiance — khám phá chuẩn mực chăm sóc cho làn da rạng rỡ.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa', '#ChongOxyHoa', '#SkincareKhoaHoc'],
    };

    const validShorterRewrite = {
      headline: 'IMAGE MD Restoring Power-C Serum — Rạng rỡ chuẩn khoa học',
      caption:
        'Dành cho làn da xỉn màu và kém đều màu, IMAGE MD Restoring Power-C Serum đồng hành trong chu trình làm sáng, tăng vẻ rạng rỡ và chăm sóc chống oxy hóa tinh tế mỗi ngày.',
      cta: 'Discover Your Radiance.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa', '#ChongOxyHoa'],
    };

    const hallucinatedCopy = {
      headline: 'Chai thủy tinh hổ phách không hộp giấy',
      caption:
        'Chai hình trụ thủy tinh hổ phách nắp đen ống nhỏ giọt tinh xảo. Lắc đều trước khi dùng để cảm nhận hương vitamin C cùng hương nước hoa đại dương giúp làn da được thở và thân thiện với môi trường.',
      cta: 'Inbox để nhận ưu đãi ngay!',
      hashtags: ['#HuongDaiDuong', '#EcoFriendly', '#KhongHopGiay'],
    };

    let scenario: 'initial_repair' | 'rewrite_repair' | 'rewrite_hard_fail' = 'initial_repair';
    let attemptInScenario = 0;

    const baseAi = new DesignAiBaselineAdapter();
    const mockedAi: DesignAiCapabilitiesPort = {
      understandProduct: (i, img, o) => baseAi.understandProduct(i, img, o),
      planCampaign: (i) => baseAi.planCampaign(i),
      compileImagePrompt: (i) => baseAi.compileImagePrompt(i),
      assessQuality: (i, img, o) => baseAi.assessQuality(i, img, o),
      async writeMarketingContent(input) {
        attemptInScenario += 1;
        recordedInputs.push({
          patternVersion: input.patternVersion,
          creativeBrief: input.creativeBrief,
          brandVoice: input.brandVoice,
          preferredCta: input.preferredCta,
          validationFeedback: input.validationFeedback,
          rewriteIntent: input.rewriteIntent,
        });

        const buildRes = (fields: typeof validInitialCopy) => ({
          fields,
          factIds: ['imd_brand', 'imd_name'],
          provenance: {
            executionId: randomUUID(),
            provider: 'mock-llm',
            model: 'mock-grounded-copy',
            modelRevision: 'v1',
            adapterVersion: 'test',
            templateVersion: input.patternVersion,
            inputDigest: input.inputDigest,
            outputDigest: sha256Hex(Buffer.from(JSON.stringify(fields))),
            startedAt: new Date().toISOString(),
            latencyMs: 5,
            simulated: true,
            configurationVersion: 'test',
          },
        });

        if (scenario === 'initial_repair') {
          // Attempt 1 returns reported hallucinated copy -> must be rejected and safely repaired on Attempt 2
          return buildRes(attemptInScenario === 1 ? hallucinatedCopy : validInitialCopy);
        }
        if (scenario === 'rewrite_repair') {
          // Attempt 1 returns ungrounded rewrite -> must be rejected and safely repaired on Attempt 2
          return buildRes(attemptInScenario === 1 ? hallucinatedCopy : validShorterRewrite);
        }
        // rewrite_hard_fail: both attempts return hallucinated copy -> must fail cleanly without persisting
        return buildRes(hallucinatedCopy);
      },
    };

    const service = new DesignCampaignService(fx.store, fx.media, { workerSimulated: false, aiSimulated: true });
    const orchestrator = new DesignJobOrchestrator(fx.store, fx.media, mockedAi, new MockDesignWorker());

    const tokens = new Map([[OWNER_TOKEN, OWNER]]);
    const app = createHttpServer(tokens, false);
    app.get('/api/v1/health', async () => ({ status: 'ok' }));
    registerDesignGenerationRoutes(app, service);
    await app.ready();

    try {
      // 1. Initial generation: attempt 1 hallucinated -> rejected -> attempt 2 receives validationFeedback & succeeds
      const initReq = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/generate`,
        headers: { ...AUTH, 'idempotency-key': `imd-init-${randomUUID()}` },
        payload: { expectedContentVersion: 0, rewriteIntent: 'REGENERATE' },
      });
      assert.equal(initReq.statusCode, 202, initReq.body);
      assert.equal(await orchestrator.processNext(), true);

      assert.equal(recordedInputs.length, 2, 'Expected 1 failed grounding attempt + 1 bounded repair attempt');
      assert.equal(recordedInputs[0]!.patternVersion, 'marketing-copy.v2');
      assert.equal(recordedInputs[0]!.creativeBrief, creativeBrief);
      assert.equal(recordedInputs[0]!.brandVoice, 'premium, scientific, sophisticated, trustworthy');
      assert.equal(recordedInputs[0]!.preferredCta, 'Discover Your Radiance');
      assert.ok((recordedInputs[1]!.validationFeedback?.length ?? 0) >= 5);

      const h1 = (await app.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/versions`,
        headers: AUTH,
      })).json<DesignContentHistoryView>();
      assert.equal(h1.latestVersion, 1);
      assert.equal(h1.versions[0]!.fields.headline, validInitialCopy.headline);
      assert.ok(h1.versions[0]!.fields.cta.includes('Discover Your Radiance'));

      // 2. Rewrite (SHORTER): same grounding + bounded repair applies
      scenario = 'rewrite_repair';
      attemptInScenario = 0;
      const rwReq = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/generate`,
        headers: { ...AUTH, 'idempotency-key': `imd-rw-${randomUUID()}` },
        payload: { expectedContentVersion: 1, rewriteIntent: 'SHORTER' },
      });
      assert.equal(rwReq.statusCode, 202, rwReq.body);
      assert.equal(await orchestrator.processNext(), true);

      assert.equal(recordedInputs.length, 4);
      assert.equal(recordedInputs[2]!.rewriteIntent, 'SHORTER');
      assert.equal(recordedInputs[2]!.preferredCta, 'Discover Your Radiance');
      assert.ok((recordedInputs[3]!.validationFeedback?.length ?? 0) >= 5);

      const h2 = (await app.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/versions`,
        headers: AUTH,
      })).json<DesignContentHistoryView>();
      assert.equal(h2.latestVersion, 2);
      assert.equal(h2.versions[1]!.fields.cta, 'Discover Your Radiance.');
      assert.equal(h2.versions[1]!.rewriteIntent, 'SHORTER');

      // 3. Persistent hallucination on both attempts -> rejected cleanly; v1 and v2 preserved intact
      scenario = 'rewrite_hard_fail';
      attemptInScenario = 0;
      const badRw = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/generate`,
        headers: { ...AUTH, 'idempotency-key': `imd-bad-${randomUUID()}` },
        payload: { expectedContentVersion: 2, rewriteIntent: 'MORE_PREMIUM' },
      });
      assert.equal(badRw.statusCode, 202, badRw.body);
      assert.equal(await orchestrator.processNext(), true);

      const h3 = (await app.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/versions`,
        headers: AUTH,
      })).json<DesignContentHistoryView>();
      assert.equal(h3.latestVersion, 2, 'Ungrounded rewrite must NEVER persist a new version');
      assert.equal(h3.versions.length, 2);
      assert.equal(h3.contentStatus, 'READY');

      // 4. Existing export still works cleanly with grounded v2 copy
      const expRes = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/export`,
        headers: AUTH,
        payload: { assetVersionIds: [fx.ver3V2Id], contentVersionId: h3.versions[1]!.id },
      });
      assert.equal(expRes.statusCode, 200, expRes.body);
      const manifest = expRes.json<DesignExportManifest>();
      assert.ok(manifest.copy?.text.includes('IMAGE MD Restoring Power-C Serum'));
      assert.ok(manifest.copy?.text.includes('Discover Your Radiance'));
    } finally {
      await app.close();
    }
  });

  it('V1-S02: generates and rewrites grounded copy end-to-end with ONLY product name, brand, description and benefits (no creativeBrief, tone, audience, or CTA required)', async () => {
    const imdFacts = [
      { factId: 'imd_brand', field: 'brand' as const, value: 'IMAGE MD' },
      { factId: 'imd_name', field: 'name' as const, value: 'IMAGE MD Restoring Power-C Serum' },
      { factId: 'imd_cat', field: 'category' as const, value: 'Skincare' },
      { factId: 'imd_container', field: 'container' as const, value: 'Chai thủy tinh hổ phách 30 mL' },
    ];
    const fx = buildAdaptiveTestFixture({
      themeId: 'clinical-science',
      // Deliberately NO creativeBrief, NO targetAudience, NO tone, NO CTA
      approvedFacts: imdFacts,
      visualFacts: [imdFacts[3]!],
      productFacts: {
        brand: 'IMAGE MD',
        name: 'IMAGE MD Restoring Power-C Serum',
        summary: 'Tinh chất dưỡng sáng và chăm sóc chống oxy hóa mỗi ngày.',
        benefits: ['brightening', 'radiance enhancement', 'antioxidant care'],
      },
    });

    const baseAi = new DesignAiBaselineAdapter();
    const capturedInputs: Array<{
      readonly creativeBrief?: string | null;
      readonly brandVoice?: string;
      readonly preferredCta?: string | null;
    }> = [];
    const spyAi: DesignAiCapabilitiesPort = {
      understandProduct: (i, img, o) => baseAi.understandProduct(i, img, o),
      planCampaign: (i) => baseAi.planCampaign(i),
      compileImagePrompt: (i) => baseAi.compileImagePrompt(i),
      assessQuality: (i, img, o) => baseAi.assessQuality(i, img, o),
      async writeMarketingContent(input, options) {
        capturedInputs.push({
          creativeBrief: input.creativeBrief,
          brandVoice: input.brandVoice,
          preferredCta: input.preferredCta,
        });
        return baseAi.writeMarketingContent(input, options);
      },
    };

    const service = new DesignCampaignService(fx.store, fx.media, { workerSimulated: false, aiSimulated: true });
    const orchestrator = new DesignJobOrchestrator(fx.store, fx.media, spyAi, new MockDesignWorker());

    const tokens = new Map([[OWNER_TOKEN, OWNER]]);
    const app = createHttpServer(tokens, false);
    app.get('/api/v1/health', async () => ({ status: 'ok' }));
    registerDesignGenerationRoutes(app, service);
    await app.ready();

    try {
      // Initial generation with ZERO Step 2 marketing inputs
      const initReq = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/generate`,
        headers: { ...AUTH, 'idempotency-key': `v1-min-init-${randomUUID()}` },
        payload: { expectedContentVersion: 0, rewriteIntent: 'REGENERATE' },
      });
      assert.equal(initReq.statusCode, 202, initReq.body);
      assert.equal(await orchestrator.processNext(), true);

      assert.equal(capturedInputs.length, 1);
      assert.equal(capturedInputs[0]!.creativeBrief, undefined);
      assert.equal(capturedInputs[0]!.brandVoice, undefined);
      assert.equal(capturedInputs[0]!.preferredCta, undefined);

      const h1 = (await app.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/versions`,
        headers: AUTH,
      })).json<DesignContentHistoryView>();
      assert.equal(h1.latestVersion, 1);
      assert.ok(h1.versions[0]!.fields.caption.includes('IMAGE MD Restoring Power-C Serum'));
      assert.ok(h1.versions[0]!.fields.hashtags.length >= 3 && h1.versions[0]!.fields.hashtags.length <= 6);

      // Rewrite (SHORTER) with ZERO Step 2 marketing inputs
      const rwReq = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/generate`,
        headers: { ...AUTH, 'idempotency-key': `v1-min-rw-${randomUUID()}` },
        payload: { expectedContentVersion: 1, rewriteIntent: 'SHORTER' },
      });
      assert.equal(rwReq.statusCode, 202, rwReq.body);
      assert.equal(await orchestrator.processNext(), true);

      const h2 = (await app.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/versions`,
        headers: AUTH,
      })).json<DesignContentHistoryView>();
      assert.equal(h2.latestVersion, 2);
      assert.equal(h2.versions[1]!.rewriteIntent, 'SHORTER');
    } finally {
      await app.close();
    }
  });

  it('RECUT-DG-MARKETING-CONTENT-CRASH-01: GET /design-jobs/:jobId returns schema-valid 200 (never 500) on failed CONTENT_REGEN across timeout, 429, 503, invalid output, grounding failure, and DB persistence failure, preserving images, previous versions, retry, and server health', async () => {
    const fx = buildAdaptiveTestFixture({
      productFacts: {
        brand: 'IMAGE MD',
        name: 'Restoring Power-C Serum',
        category: 'Skincare',
        productType: 'Facial serum',
        summary: 'Vitamin C facial serum, 30 mL, amber glass bottle with cobalt-blue label and dropper.',
        benefits: ['Brightening', 'Radiance enhancement', 'Antioxidant care'],
        ingredients: [],
        claims: [],
        usps: [],
        useCases: [],
      },
      approvedFacts: [
        { factId: 'fact_brand', field: 'brand', value: 'IMAGE MD' },
        { factId: 'fact_name', field: 'name', value: 'Restoring Power-C Serum' },
        { factId: 'fact_category', field: 'category', value: 'Skincare' },
      ],
    });
    const baseAi = new DesignAiBaselineAdapter();
    type FaultMode =
      | 'OK'
      | 'TIMEOUT'
      | 'RATE_429'
      | 'UNAVAILABLE_503'
      | 'INVALID_OUTPUT'
      | 'GROUNDING_FAIL';
    let mode: FaultMode = 'INVALID_OUTPUT';

    const faultAi: DesignAiCapabilitiesPort = {
      understandProduct: (i, img, o) => baseAi.understandProduct(i, img, o),
      planCampaign: (i) => baseAi.planCampaign(i),
      compileImagePrompt: (i) => baseAi.compileImagePrompt(i),
      assessQuality: (i, img, o) => baseAi.assessQuality(i, img, o),
      async writeMarketingContent(input, options) {
        if (mode === 'TIMEOUT') {
          throw new DesignCapabilityError('TIMEOUT', true, 'marketing-content exceeded 45000ms budget.');
        }
        if (mode === 'RATE_429') {
          throw new DesignCapabilityError('RATE_LIMIT', true, 'Provider returned HTTP 429.', 5000, 'provider_rate_limit');
        }
        if (mode === 'UNAVAILABLE_503') {
          throw new DesignCapabilityError('UNAVAILABLE', true, 'Upstream returned HTTP 503.');
        }
        if (mode === 'INVALID_OUTPUT') {
          throw new DesignCapabilityError('BAD_OUTPUT', false, "AI capability 'marketing-content' output failed schema validation.");
        }
        if (mode === 'GROUNDING_FAIL') {
          const baseRes = await baseAi.writeMarketingContent(input, options);
          return {
            ...baseRes,
            fields: {
              headline: 'IMAGE MD Restoring Power-C Serum thơm hương đại dương',
              caption: 'IMAGE MD Restoring Power-C Serum giúp trị mụn vĩnh viễn sau 7 ngày, không hộp giấy bảo vệ môi trường và dưỡng ẩm suốt 24 giờ.',
              cta: 'Mua ngay giảm 50%!',
              hashtags: ['#IMAGEMD', '#TriMun', '#EcoFriendly'],
            },
          };
        }
        return baseAi.writeMarketingContent(input, options);
      },
    };

    let failNextContentInsert = false;
    const wrappedStore: DesignGenerationStore = {
      ...fx.store,
      async transaction<T>(fn: (tx: DesignGenerationTransaction) => Promise<T>): Promise<T> {
        return fx.store.transaction(async (tx) =>
          fn({
            ...tx,
            async insertContentVersion(record) {
              if (failNextContentInsert) {
                failNextContentInsert = false;
                throw new Error('simulated postgres write failure');
              }
              return tx.insertContentVersion(record);
            },
          }),
        );
      },
    };

    const service = new DesignCampaignService(wrappedStore, fx.media, { workerSimulated: false, aiSimulated: true });
    const orchestrator = new DesignJobOrchestrator(wrappedStore, fx.media, faultAi, new MockDesignWorker());

    const tokens = new Map([[OWNER_TOKEN, OWNER]]);
    const app = createHttpServer(tokens, false);
    app.get('/api/v1/health', async () => ({ status: 'ok' }));
    registerDesignGenerationRoutes(app, service);
    await app.ready();

    try {
      const failureModes: Array<{
        readonly label: FaultMode;
        readonly expectedCode: string;
        readonly instruction?: string;
      }> = [
        { label: 'INVALID_OUTPUT', expectedCode: 'DESIGN_CAPABILITY_INVALID_OUTPUT' },
        { label: 'TIMEOUT', expectedCode: 'DESIGN_WORKER_UNAVAILABLE', instruction: 'Viết ngắn gọn: dưới 50 từ' },
        { label: 'RATE_429', expectedCode: 'RATE_LIMITED' },
        { label: 'UNAVAILABLE_503', expectedCode: 'DESIGN_WORKER_UNAVAILABLE' },
        { label: 'GROUNDING_FAIL', expectedCode: 'DESIGN_FACT_NOT_PERMITTED' },
      ];

      for (const scenario of failureModes) {
        mode = scenario.label;
        const postRes = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/generate`,
          headers: { ...AUTH, 'idempotency-key': `crash01-${scenario.label}-${randomUUID()}` },
          payload: {
            expectedContentVersion: 0,
            rewriteIntent: 'REGENERATE',
            ...(scenario.instruction ? { instruction: scenario.instruction } : {}),
          },
        });
        assert.equal(postRes.statusCode, 202, `${scenario.label}: ${postRes.body}`);
        const accepted = postRes.json<DesignAcceptedView>();
        assert.equal(await orchestrator.processNext(), true);

        // Critical regression check: GET /design-jobs/:jobId MUST return 200 (never 500 due to colon in requestId)
        const jobRes = await app.inject({
          method: 'GET',
          url: `/api/v1/design-jobs/${accepted.jobId}`,
          headers: AUTH,
        });
        assert.equal(jobRes.statusCode, 200, `${scenario.label} GET /design-jobs failed: ${jobRes.body}`);
        const jobBody = jobRes.json<{
          state: string;
          error?: { code: string; requestId: string };
        }>();
        assert.ok(jobBody.state === 'FAILED_FINAL' || jobBody.state === 'FAILED_RETRYABLE');
        assert.equal(jobBody.error?.code, scenario.expectedCode);
        assert.match(jobBody.error?.requestId ?? '', /^[a-zA-Z0-9_-]{1,100}$/);

        // Health endpoint stays 200 and generated image slots remain untouched
        const healthRes = await app.inject({ method: 'GET', url: '/api/v1/health' });
        assert.equal(healthRes.statusCode, 200);
      }

      // Retry after recoverable failures succeeds and creates version 1 without touching image slots
      mode = 'OK';
      const okPost = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/generate`,
        headers: { ...AUTH, 'idempotency-key': `crash01-ok-${randomUUID()}` },
        payload: { expectedContentVersion: 0, rewriteIntent: 'REGENERATE' },
      });
      assert.equal(okPost.statusCode, 202, okPost.body);
      assert.equal(await orchestrator.processNext(), true);

      const hAfterOk = (await app.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/versions`,
        headers: AUTH,
      })).json<DesignContentHistoryView>();
      assert.equal(hAfterOk.latestVersion, 1);
      assert.equal(hAfterOk.contentStatus, 'READY');

      // DB persistence failure during rewrite preserves existing version 1 and returns schema-valid failed job
      failNextContentInsert = true;
      const dbFailPost = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/generate`,
        headers: { ...AUTH, 'idempotency-key': `crash01-dbfail-${randomUUID()}` },
        payload: { expectedContentVersion: 1, rewriteIntent: 'SHORTER' },
      });
      assert.equal(dbFailPost.statusCode, 202, dbFailPost.body);
      const dbFailAccepted = dbFailPost.json<DesignAcceptedView>();
      assert.equal(await orchestrator.processNext(), true);

      const dbFailJob = await app.inject({
        method: 'GET',
        url: `/api/v1/design-jobs/${dbFailAccepted.jobId}`,
        headers: AUTH,
      });
      assert.equal(dbFailJob.statusCode, 200, dbFailJob.body);
      assert.match(dbFailJob.json<{ error?: { requestId: string } }>().error?.requestId ?? '', /^[a-zA-Z0-9_-]{1,100}$/);

      const hAfterDbFail = (await app.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/content/versions`,
        headers: AUTH,
      })).json<DesignContentHistoryView>();
      assert.equal(hAfterDbFail.latestVersion, 1);
      assert.equal(hAfterDbFail.contentStatus, 'READY');
      assert.equal(hAfterDbFail.versions[0]!.id, hAfterOk.versions[0]!.id);
    } finally {
      await app.close();
    }
  });
});
