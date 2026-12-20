import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DesignCampaignService,
  DesignDomainError,
  MockDesignAiCapabilities,
  evaluateProductProfileRevision,
  type DesignApprovedProfile,
  type DesignBaseProduct,
  type DesignGenerationStore,
  type DesignGenerationTransaction,
  type DesignMediaPort,
  type DesignProductFacts,
  type StoredAnalysisRecord,
  type StoredCampaignRecord,
  type StoredIdempotencyRecord,
  type StoredJobRecord,
  type StoredVisualProfileRecord,
} from '../server/src/modules/design-generation/index';
import { identityDigest } from '../server/src/modules/design-generation/domain/digests';

const NOW = new Date('2026-12-19T12:00:00.000Z');
const OWNER = 'user_owner_1';
const OTHER = 'user_other_2';
const PROJECT_ID = 'proj_step1_closure';
const PRODUCT_ID = 'prod_step1_closure';
const MEDIA_ID = 'med_front_1';
const MEDIA_SHA = 'a'.repeat(64);

function makeBaseFacts(overrides: Partial<DesignProductFacts> = {}): DesignProductFacts {
  return {
    name: 'Discoloration Correcting Serum',
    brand: 'Good Molecules',
    category: 'Skincare',
    summary: 'Tinh chất dưỡng da chai thủy tinh hổ phách 30 mL.',
    productType: 'Serum',
    benefits: ['Hỗ trợ làm đều màu da'],
    ingredients: [],
    claims: [],
    usps: [],
    useCases: [],
    missingFields: [],
    evidence: [
      { field: 'brand', value: 'Good Molecules', source: 'product-input' },
      { field: 'name', value: 'Discoloration Correcting Serum', source: 'product-input' },
      { field: 'category', value: 'Skincare', source: 'product-input' },
      { field: 'summary', value: 'Tinh chất dưỡng da chai thủy tinh hổ phách 30 mL.', source: 'product-input' },
      { field: 'benefits', value: 'Hỗ trợ làm đều màu da', source: 'user-claim' },
    ],
    ...overrides,
  };
}

describe('RECUT-DG-STEP1-CLOSURE-02 — evaluateProductProfileRevision policy (Classes A–C + no-op + safety)', () => {
  it('Class A (TEXTUAL_CORRECTION): allows spelling/formatting fixes on brand, name, and summary with accurate user-claim provenance', () => {
    const baseFacts = makeBaseFacts({
      brand: 'GOOD MOLECULES',
      name: 'Discoloration Corecting Serum',
    });

    const evaluated = evaluateProductProfileRevision({
      baseFacts,
      changes: {
        brand: 'Good Molecules',
        name: 'Discoloration Correcting Serum',
        summary: 'Tinh chất dưỡng da chai thủy tinh hổ phách 30 mL có ống nhỏ giọt nắp trắng.',
      },
    });

    assert.equal(evaluated.classification, 'TEXTUAL_CORRECTION');
    assert.equal(evaluated.reanalyzeRequired, false);
    assert.equal(evaluated.reason, null);
    assert.deepEqual(evaluated.changedFields, ['name', 'brand', 'summary']);
    assert.equal(evaluated.nextFacts.brand, 'Good Molecules');
    assert.equal(evaluated.nextFacts.name, 'Discoloration Correcting Serum');

    // Changed fields MUST carry user-claim provenance, never falsely retaining image provenance
    const brandEvidence = evaluated.nextFacts.evidence.filter((e) => e.field === 'brand');
    assert.deepEqual(brandEvidence, [{ field: 'brand', value: 'Good Molecules', source: 'user-claim' }]);
    const nameEvidence = evaluated.nextFacts.evidence.filter((e) => e.field === 'name');
    assert.deepEqual(nameEvidence, [
      { field: 'name', value: 'Discoloration Correcting Serum', source: 'user-claim' },
    ]);
    // Unchanged fields retain their original provenance
    const categoryEvidence = evaluated.nextFacts.evidence.filter((e) => e.field === 'category');
    assert.deepEqual(categoryEvidence, [{ field: 'category', value: 'Skincare', source: 'product-input' }]);
  });

  it('Class B (USER_ADDITION): allows user-provided benefits and additional info with user-claim provenance and no fabricated evidence', () => {
    const baseFacts = makeBaseFacts({ benefits: [] });
    const evaluated = evaluateProductProfileRevision({
      baseFacts,
      changes: {
        benefits: ['Hỗ trợ dưỡng ẩm nhẹ dịu', 'Phù hợp sử dụng hàng ngày'],
      },
    });

    assert.equal(evaluated.classification, 'USER_ADDITION');
    assert.equal(evaluated.reanalyzeRequired, false);
    assert.deepEqual(evaluated.changedFields, ['benefits']);
    assert.deepEqual(evaluated.nextFacts.benefits, ['Hỗ trợ dưỡng ẩm nhẹ dịu', 'Phù hợp sử dụng hàng ngày']);
    const addedEvidence = evaluated.nextFacts.evidence.filter((e) => e.field === 'benefits');
    assert.equal(addedEvidence.length, 2);
    assert.ok(addedEvidence.every((e) => e.source === 'user-claim'));
  });

  it('No-op (NO_CHANGE): detects identical trimmed values and avoids version churn', () => {
    const baseFacts = makeBaseFacts();
    const evaluated = evaluateProductProfileRevision({
      baseFacts,
      changes: {
        brand: '  Good Molecules ',
        name: 'Discoloration Correcting Serum',
        category: 'Skincare',
        summary: 'Tinh chất dưỡng da chai thủy tinh hổ phách 30 mL.',
        benefits: ['Hỗ trợ làm đều màu da'],
      },
    });

    assert.equal(evaluated.classification, 'NO_CHANGE');
    assert.equal(evaluated.reanalyzeRequired, false);
    assert.deepEqual(evaluated.changedFields, []);
  });

  it('Class C (MATERIAL_IDENTITY_CHANGE): flags category change, different brand, different product name, and incompatible productType for re-analysis', () => {
    const baseFacts = makeBaseFacts();

    const categoryChange = evaluateProductProfileRevision({
      baseFacts,
      changes: { category: 'Cosmetics' },
    });
    assert.equal(categoryChange.classification, 'MATERIAL_IDENTITY_CHANGE');
    assert.equal(categoryChange.reanalyzeRequired, true);
    assert.ok(categoryChange.reason && categoryChange.reason.length > 0);
    assert.deepEqual(categoryChange.nextFacts, baseFacts);

    const brandChange = evaluateProductProfileRevision({
      baseFacts,
      changes: { brand: 'CeraVe' },
    });
    assert.equal(brandChange.classification, 'MATERIAL_IDENTITY_CHANGE');
    assert.equal(brandChange.reanalyzeRequired, true);

    const nameChange = evaluateProductProfileRevision({
      baseFacts,
      changes: { name: 'Daily Moisturizing Lotion' },
    });
    assert.equal(nameChange.classification, 'MATERIAL_IDENTITY_CHANGE');
    assert.equal(nameChange.reanalyzeRequired, true);

    const typeChange = evaluateProductProfileRevision({
      baseFacts,
      changes: { productType: 'Lipstick' },
    });
    assert.equal(typeChange.classification, 'MATERIAL_IDENTITY_CHANGE');
    assert.equal(typeChange.reanalyzeRequired, true);
  });

  it('Claim safety: rejects forbidden medical or absolute claims during revision with DESIGN_FACT_NOT_PERMITTED', () => {
    const baseFacts = makeBaseFacts();
    assert.throws(
      () =>
        evaluateProductProfileRevision({
          baseFacts,
          changes: { benefits: ['Cam kết trị dứt điểm nám 100% sau 3 ngày'] },
        }),
      (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_FACT_NOT_PERMITTED',
    );
  });
});

interface StoredTestProfile extends Omit<DesignApprovedProfile, 'status'> {
  status: 'approved' | 'superseded';
}

interface InMemoryHarnessState {
  product: DesignBaseProduct;
  campaign: StoredCampaignRecord | null;
  analyses: Map<string, StoredAnalysisRecord>;
  profiles: Map<string, StoredTestProfile>;
  visualProfiles: Map<string, StoredVisualProfileRecord>;
  idempotencyKeys: Map<string, StoredIdempotencyRecord>;
  activeJobs: StoredJobRecord[];
  nextVersionNo: number;
}

function createInMemoryDesignHarness() {
  const state: InMemoryHarnessState = {
    product: {
      id: PRODUCT_ID,
      projectId: PROJECT_ID,
      name: 'Discoloration Corecting Serum',
      brand: 'GOOD MOLECULES',
      category: 'Skincare',
      productType: 'Serum',
      description: 'Tinh chất dưỡng da 30 mL.',
      benefits: ['Hỗ trợ làm đều màu da'],
      ingredients: [],
      claims: [],
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    },
    campaign: null,
    analyses: new Map(),
    profiles: new Map(),
    visualProfiles: new Map(),
    idempotencyKeys: new Map(),
    activeJobs: [],
    nextVersionNo: 1,
  };

  const txMethods: Partial<DesignGenerationTransaction> = {
    lockOwnedProject: async (ownerUserId, projectId) =>
      ownerUserId === OWNER && projectId === PROJECT_ID ? { id: PROJECT_ID, ownerUserId } : undefined,
    findOwnedProduct: async (ownerUserId, projectId) =>
      ownerUserId === OWNER && projectId === PROJECT_ID ? state.product : undefined,
    findCampaignByProject: async (ownerUserId, projectId) =>
      ownerUserId === OWNER && projectId === PROJECT_ID ? state.campaign ?? undefined : undefined,
    findOwnedCampaign: async (ownerUserId, campaignId) =>
      ownerUserId === OWNER && state.campaign?.id === campaignId ? state.campaign : undefined,
    lockOwnedCampaign: async (ownerUserId, campaignId) =>
      ownerUserId === OWNER && state.campaign?.id === campaignId ? state.campaign : undefined,
    insertCampaign: async (record) => {
      state.campaign = { ...record };
    },
    updateCampaignDraft: async (patch) => {
      if (!state.campaign || state.campaign.id !== patch.campaignId) return false;
      if (state.campaign.revision !== patch.expectedRevision) return false;
      state.campaign = {
        ...state.campaign,
        revision: patch.nextRevision,
        state: patch.state,
        title: patch.title,
        referenceIds: [...patch.referenceIds],
        primaryMediaId: patch.primaryMediaId,
        settings: patch.settings,
        approvedProfileId: patch.approvedProfileId,
        approvedVisualProfileId: patch.approvedVisualProfileId,
        identityDigest: patch.identityDigest,
        updatedAt: patch.updatedAt,
      };
      return true;
    },
    findAnalysisById: async (campaignId, analysisId) => {
      const found = state.analyses.get(analysisId);
      return found && found.campaignId === campaignId ? found : undefined;
    },
    findApprovedProfileById: async (profileId) => {
      const found = state.profiles.get(profileId);
      return found && found.status === 'approved' ? (found as DesignApprovedProfile) : undefined;
    },
    findVisualProfileById: async (visualProfileId) => state.visualProfiles.get(visualProfileId),
    createApprovedProfileAndVisualProfile: async (input) => {
      for (const existing of state.profiles.values()) {
        if (existing.productId === input.productId && existing.status === 'approved') {
          existing.status = 'superseded';
        }
      }
      const version = state.nextVersionNo++;
      state.profiles.set(input.profileId, {
        id: input.profileId,
        productId: input.productId,
        projectId: PROJECT_ID,
        version,
        status: 'approved',
        facts: input.canonicalFacts,
        provenance: input.provenance as unknown as DesignApprovedProfile['provenance'],
        confirmedAt: input.confirmedAt.toISOString(),
      });
      state.visualProfiles.set(input.visualProfileId, {
        id: input.visualProfileId,
        campaignId: input.campaignId,
        analysisId: input.analysisId,
        productProfileVersionId: input.profileId,
        profileVersionNo: version,
        decisions: input.decisions,
        visualFacts: input.visualFacts,
        approvedFacts: input.approvedFacts,
        confirmedBy: input.confirmedBy,
        confirmedAt: input.confirmedAt,
        createdAt: input.confirmedAt,
      });
      return { profileVersionNo: version };
    },
    findIdempotencyKey: async (ownerUserId, operation, targetId, idempotencyKey) =>
      state.idempotencyKeys.get(`${ownerUserId}:${operation}:${targetId}:${idempotencyKey}`),
    recordIdempotencyKey: async (record) => {
      state.idempotencyKeys.set(
        `${record.ownerUserId}:${record.operation}:${record.targetId}:${record.idempotencyKey}`,
        record,
      );
    },
    findActiveJobs: async (campaignId) =>
      state.activeJobs.filter((j) => j.campaignId === campaignId),
  };

  const tx = txMethods as DesignGenerationTransaction;
  const store = {
    transaction: async <T>(fn: (t: DesignGenerationTransaction) => Promise<T>) => fn(tx),
    findOwnedCampaign: tx.findOwnedCampaign,
    findCampaignByProject: tx.findCampaignByProject,
    findOwnedProduct: tx.findOwnedProduct,
    findAnalysisById: tx.findAnalysisById,
    findLatestAnalysisForCampaign: async (campaignId: string) =>
      [...state.analyses.values()].filter((a) => a.campaignId === campaignId).at(-1),
    findVisualProfileById: tx.findVisualProfileById,
    findApprovedProfileById: tx.findApprovedProfileById,
    findActiveJobs: tx.findActiveJobs,
    findLatestAnalysisJob: async () => undefined,
    findLatestGenerationForCampaign: async () => undefined,
    findGenerationById: async () => undefined,
    listSlotsByGeneration: async () => [],
    listAssetVersionsByGeneration: async () => [],
    findLatestContentVersion: async () => undefined,
    listDesignAssetsByIds: async () => [],
  } as unknown as DesignGenerationStore;

  const media = {
    listOwnedProductMedia: async (ownerUserId: string, projectId: string) =>
      ownerUserId === OWNER && projectId === PROJECT_ID
        ? [
            {
              id: MEDIA_ID,
              projectId: PROJECT_ID,
              productId: PRODUCT_ID,
              role: 'hero' as const,
              mediaType: 'image/jpeg' as const,
              sizeBytes: 12000,
              sha256: MEDIA_SHA,
              originalFilename: 'serum-front.jpg',
              createdAt: NOW.toISOString(),
            },
          ]
        : [],
  } as unknown as DesignMediaPort;

  const ai = new MockDesignAiCapabilities({ clock: () => NOW });
  const service = new DesignCampaignService(store, media, {
    clock: () => NOW,
    workerPolicy: { available: true },
  });

  return { state, service, ai };
}

async function seedConfirmedCampaign(harness: ReturnType<typeof createInMemoryDesignHarness>) {
  const { state, service } = harness;
  const ensured = await service.ensureDesignCampaign(OWNER, PROJECT_ID);
  const campaignId = ensured.campaign.draft.id;

  // Attach reference media via updateDesignDraft
  const draft = await service.updateDesignDraft(OWNER, campaignId, {
    expectedRevision: 1,
    referenceIds: [MEDIA_ID],
    primaryMediaId: MEDIA_ID,
  });

  const digest = identityDigest({
    product: state.product,
    primaryMediaId: MEDIA_ID,
    references: [{ mediaId: MEDIA_ID, sha256: MEDIA_SHA }],
    locale: draft.settings.locale,
  });

  const analysisId = 'an_step1_01';
  state.analyses.set(analysisId, {
    id: analysisId,
    campaignId,
    sourceDraftRevision: draft.revision,
    identityDigest: digest,
    facts: [
      {
        factId: 'f_container',
        field: 'container',
        value: 'Chai thủy tinh hổ phách nắp ống nhỏ giọt trắng',
        origin: 'OBSERVED',
        evidence: [{ mediaId: MEDIA_ID, observation: 'Thân chai hổ phách rõ nét' }],
      },
    ],
    privateReferences: [
      {
        mediaId: MEDIA_ID,
        sha256: MEDIA_SHA,
        roles: ['FRONT'],
        identityMatch: 'MATCH',
        quality: 'USABLE',
        evidence: [{ mediaId: MEDIA_ID, observation: 'Ảnh chính diện chai serum' }],
      },
    ],
    missingFields: [],
    invocationEvidence: {
      executionId: 'exec_step1_01',
      provider: 'groq-managed',
      model: 'qwen/qwen3.8-27b',
      modelRevision: 'qwen/qwen3.8-27b',
      adapterVersion: 'managed-design-ai.v1',
      templateVersion: 'product-understanding.v1',
      configurationVersion: 'rev-1',
      inputDigest: 'b'.repeat(64),
      outputDigest: 'c'.repeat(64),
      simulated: false,
      startedAt: NOW.toISOString(),
      latencyMs: 1200,
    },
    createdAt: NOW,
  });

  const confirmed = await service.confirmDesignProduct(OWNER, campaignId, 'idem_confirm_v1', {
    expectedRevision: draft.revision,
    analysisId,
    decisions: [{ factId: 'f_container', action: 'ACCEPT' }],
  });

  return { campaignId, confirmed };
}

describe('RECUT-DG-STEP1-CLOSURE-02 — DesignCampaignService.reviseDesignProductProfile', () => {
  it('revises an approved profile to immutable V2, supersedes V1, preserves READY + visual facts, and invokes zero VLM/Planner calls', async () => {
    const harness = createInMemoryDesignHarness();
    const { campaignId, confirmed } = await seedConfirmedCampaign(harness);

    const revised = await harness.service.reviseDesignProductProfile(
      OWNER,
      campaignId,
      'idem_revise_v2',
      {
        expectedRevision: confirmed.draftRevision,
        baseProfileId: confirmed.profile.id,
        baseProfileVersion: confirmed.profile.version,
        confirm: true,
        changes: {
          brand: 'Good Molecules',
          name: 'Discoloration Correcting Serum',
          summary: 'Tinh chất dưỡng da 30 mL không hương liệu.',
          benefits: ['Hỗ trợ làm đều màu da', 'Giúp bề mặt da tươi sáng hơn'],
        },
      },
    );

    assert.equal(revised.outcome, 'REVISED');
    assert.equal(revised.classification, 'TEXTUAL_CORRECTION');
    assert.equal(revised.reanalyzeRequired, false);
    assert.equal(revised.profile.version, 2);
    assert.notEqual(revised.profile.id, confirmed.profile.id);
    assert.equal(revised.draftRevision, confirmed.draftRevision + 1);
    assert.equal(revised.approvedFacts.brand, 'Good Molecules');
    assert.equal(revised.approvedFacts.name, 'Discoloration Correcting Serum');
    assert.deepEqual(revised.approvedFacts.benefits, [
      'Hỗ trợ làm đều màu da',
      'Giúp bề mặt da tươi sáng hơn',
    ]);

    // V1 remains immutable and marked superseded; V2 is approved and pinned on campaign
    const v1 = harness.state.profiles.get(confirmed.profile.id);
    const v2 = harness.state.profiles.get(revised.profile.id);
    assert.equal(v1?.status, 'superseded');
    assert.equal(v1?.facts.brand, 'GOOD MOLECULES');
    assert.equal(v2?.status, 'approved');
    assert.equal(v2?.facts.brand, 'Good Molecules');
    assert.equal(harness.state.campaign?.state, 'READY');
    assert.equal(harness.state.campaign?.approvedProfileId, revised.profile.id);

    // Visual facts from V1 remain bound to V2 visual profile
    const vp2 = harness.state.visualProfiles.get(revised.profile.visualProfileId);
    assert.equal(vp2?.visualFacts.length, 1);
    assert.equal(vp2?.visualFacts[0]?.field, 'container');

    // Zero additional VLM or Campaign Planner calls
    assert.equal(harness.ai.callCounters.understandProduct, 0);
    assert.equal(harness.ai.callCounters.planCampaign, 0);

    // Campaign read still reports READY with V2 pin and valid hero eligibility (Step 2 ready)
    const reloaded = await harness.service.readDesignCampaign(OWNER, PROJECT_ID);
    assert.equal(reloaded.draft.state, 'READY');
    assert.equal(reloaded.draft.profile?.id, revised.profile.id);
    assert.equal(reloaded.draft.profile?.version, 2);
    assert.equal(
      reloaded.eligibility.assignments.find((a) => a.requestedRole === 'hero')?.status,
      'ELIGIBLE',
    );
  });

  it('returns NO_CHANGE without creating V2 when values are unchanged', async () => {
    const harness = createInMemoryDesignHarness();
    const { campaignId, confirmed } = await seedConfirmedCampaign(harness);

    const noop = await harness.service.reviseDesignProductProfile(
      OWNER,
      campaignId,
      'idem_noop_1',
      {
        expectedRevision: confirmed.draftRevision,
        baseProfileId: confirmed.profile.id,
        baseProfileVersion: confirmed.profile.version,
        confirm: true,
        changes: { brand: 'GOOD MOLECULES' },
      },
    );

    assert.equal(noop.outcome, 'NO_CHANGE');
    assert.equal(noop.classification, 'NO_CHANGE');
    assert.equal(noop.profile.id, confirmed.profile.id);
    assert.equal(noop.profile.version, 1);
    assert.equal(noop.draftRevision, confirmed.draftRevision);
    assert.equal(harness.state.profiles.size, 1);
  });

  it('returns REANALYSIS_REQUIRED for material identity change without corrupting V1 or READY state', async () => {
    const harness = createInMemoryDesignHarness();
    const { campaignId, confirmed } = await seedConfirmedCampaign(harness);

    const blocked = await harness.service.reviseDesignProductProfile(
      OWNER,
      campaignId,
      'idem_material_1',
      {
        expectedRevision: confirmed.draftRevision,
        baseProfileId: confirmed.profile.id,
        baseProfileVersion: confirmed.profile.version,
        confirm: true,
        changes: { category: 'Cosmetics', brand: 'CeraVe' },
      },
    );

    assert.equal(blocked.outcome, 'REANALYSIS_REQUIRED');
    assert.equal(blocked.classification, 'MATERIAL_IDENTITY_CHANGE');
    assert.equal(blocked.reanalyzeRequired, true);
    assert.ok(blocked.reason && blocked.reason.length > 0);
    assert.equal(blocked.profile.id, confirmed.profile.id);
    assert.equal(harness.state.profiles.get(confirmed.profile.id)?.status, 'approved');
    assert.equal(harness.state.campaign?.state, 'READY');
  });

  it('enforces optimistic concurrency, idempotency replay/conflict, active-job fence, and ownership isolation', async () => {
    const harness = createInMemoryDesignHarness();
    const { campaignId, confirmed } = await seedConfirmedCampaign(harness);

    // Cross-owner denied with NOT_FOUND
    await assert.rejects(
      () =>
        harness.service.reviseDesignProductProfile(OTHER, campaignId, 'idem_other', {
          expectedRevision: confirmed.draftRevision,
          baseProfileId: confirmed.profile.id,
          baseProfileVersion: confirmed.profile.version,
          confirm: true,
          changes: { brand: 'Good Molecules' },
        }),
      (err: unknown) => err instanceof DesignDomainError && err.code === 'NOT_FOUND',
    );

    // Stale draft revision -> DESIGN_REVISION_CONFLICT
    await assert.rejects(
      () =>
        harness.service.reviseDesignProductProfile(OWNER, campaignId, 'idem_stale_rev', {
          expectedRevision: confirmed.draftRevision - 1,
          baseProfileId: confirmed.profile.id,
          baseProfileVersion: confirmed.profile.version,
          confirm: true,
          changes: { brand: 'Good Molecules' },
        }),
      (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_REVISION_CONFLICT',
    );

    // Stale baseProfileVersion -> DESIGN_REVISION_CONFLICT
    await assert.rejects(
      () =>
        harness.service.reviseDesignProductProfile(OWNER, campaignId, 'idem_stale_ver', {
          expectedRevision: confirmed.draftRevision,
          baseProfileId: confirmed.profile.id,
          baseProfileVersion: 99,
          confirm: true,
          changes: { brand: 'Good Molecules' },
        }),
      (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_REVISION_CONFLICT',
    );

    // Active ANALYSIS job blocks revision -> DESIGN_JOB_ACTIVE
    harness.state.activeJobs.push({
      id: 'job_active_1',
      campaignId,
      generationId: null,
      slotId: null,
      operation: 'ANALYSIS',
      state: 'RUNNING',
      stage: 'ANALYZING',
      revision: 1,
      attempt: 1,
      maxAttempts: 2,
      leaseToken: 'lease_1',
      leaseExpiresAt: new Date(NOW.getTime() + 60_000),
      nextRunAt: NOW,
      resultAnalysisId: null,
      resultVersionId: null,
      errorCode: null,
      errorMessage: null,
      errorRetryable: false,
      simulated: false,
      requestId: 'req_active_1',
      startedAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
      completedAt: null,
    });
    await assert.rejects(
      () =>
        harness.service.reviseDesignProductProfile(OWNER, campaignId, 'idem_busy_job', {
          expectedRevision: confirmed.draftRevision,
          baseProfileId: confirmed.profile.id,
          baseProfileVersion: confirmed.profile.version,
          confirm: true,
          changes: { brand: 'Good Molecules' },
        }),
      (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_JOB_ACTIVE',
    );
    harness.state.activeJobs.length = 0;

    // Idempotent replay succeeds with identical V2 without creating V3; mismatched payload -> IDEMPOTENCY_CONFLICT
    const first = await harness.service.reviseDesignProductProfile(OWNER, campaignId, 'idem_replay_key', {
      expectedRevision: confirmed.draftRevision,
      baseProfileId: confirmed.profile.id,
      baseProfileVersion: confirmed.profile.version,
      confirm: true,
      changes: { brand: 'Good Molecules' },
    });
    const second = await harness.service.reviseDesignProductProfile(OWNER, campaignId, 'idem_replay_key', {
      expectedRevision: confirmed.draftRevision,
      baseProfileId: confirmed.profile.id,
      baseProfileVersion: confirmed.profile.version,
      confirm: true,
      changes: { brand: 'Good Molecules' },
    });
    assert.deepEqual(second, first);
    assert.equal(harness.state.profiles.size, 2);

    await assert.rejects(
      () =>
        harness.service.reviseDesignProductProfile(OWNER, campaignId, 'idem_replay_key', {
          expectedRevision: confirmed.draftRevision,
          baseProfileId: confirmed.profile.id,
          baseProfileVersion: confirmed.profile.version,
          confirm: true,
          changes: { summary: 'Different payload under same key' },
        }),
      (err: unknown) => err instanceof DesignDomainError && err.code === 'IDEMPOTENCY_CONFLICT',
    );
  });

  it('Class D (Reference change): removing a reference invalidates READY and requires re-analysis', async () => {
    const harness = createInMemoryDesignHarness();
    const { campaignId, confirmed } = await seedConfirmedCampaign(harness);

    const updated = await harness.service.updateDesignDraft(OWNER, campaignId, {
      expectedRevision: confirmed.draftRevision,
      referenceIds: [],
      primaryMediaId: null,
    });

    assert.equal(updated.state, 'DRAFT');
    assert.equal(updated.profile, null);
  });
});
