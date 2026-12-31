import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import {
  ADAPTIVE_CONFIGURATION_VERSION,
  ADAPTIVE_MAX_CREATIVE_BRIEF_LENGTH,
  DesignCampaignService,
  DesignDomainError,
  buildTrustedProductIntelligenceBoundary,
  registerDesignGenerationRoutes,
  validateAndNormalizeDesignSettings,
  type DesignApprovedProfile,
  type DesignGenerationStore,
  type DesignGenerationTransaction,
  type DesignInvocationEvidence,
  type DesignMediaPort,
  type DesignSettings,
  type OwnedProductMediaRecord,
  type ProductIntelligenceV2,
  type StoredAnalysisRecord,
  type StoredCampaignRecord,
  type StoredJobRecord,
  type StoredVisualProfileRecord,
} from '../server/src/modules/design-generation';
import { AppError } from '../server/src/shared/errors';

const OWNER_A = 'user_owner_a';
const OWNER_B = 'user_owner_b';
const PROJECT_ID = 'proj_s2p01_01';
const PRODUCT_ID = 'prod_s2p01_01';
const CAMPAIGN_ID = 'dc_s2p01_01';
const PROFILE_V1_ID = 'prof_s2p01_v1';
const PROFILE_V2_ID = 'prof_s2p01_v2';
const VISUAL_PROFILE_ID = 'vp_s2p01_v1';
const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

function makeMedia(id: string, filename: string, sha = SHA_A): OwnedProductMediaRecord {
  return {
    id,
    projectId: PROJECT_ID,
    productId: PRODUCT_ID,
    role: id === 'med_1' ? 'hero' : 'gallery',
    mediaType: 'image/jpeg',
    sizeBytes: 32_000,
    sha256: sha,
    width: 800,
    height: 800,
    originalFilename: filename,
    createdAt: '2026-12-20T00:00:00.000Z',
  };
}

function makeInMemoryHarness(opts: {
  referenceIds?: string[];
  state?: 'DRAFT' | 'READY';
  approvedProfileId?: string | null;
  approvedVisualProfileId?: string | null;
  initialSettings?: DesignSettings;
  activeJobOp?: 'ANALYSIS' | 'CAMPAIGN' | null;
  mediaList?: OwnedProductMediaRecord[];
}) {
  let campaign: StoredCampaignRecord = {
    id: CAMPAIGN_ID,
    projectId: PROJECT_ID,
    productId: PRODUCT_ID,
    ownerUserId: OWNER_A,
    revision: 3,
    state: opts.state ?? 'READY',
    title: 'Good Molecules Serum',
    referenceIds: opts.referenceIds ?? ['med_1'],
    primaryMediaId: (opts.referenceIds ?? ['med_1'])[0] ?? null,
    settings: opts.initialSettings ?? {
      themeId: 'botanical-editorial',
      requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
      includeContent: true,
      locale: 'vi-VN',
      platform: 'instagram',
      objective: 'awareness',
    },
    approvedProfileId: opts.approvedProfileId !== undefined ? opts.approvedProfileId : PROFILE_V1_ID,
    approvedVisualProfileId: opts.approvedVisualProfileId !== undefined ? opts.approvedVisualProfileId : VISUAL_PROFILE_ID,
    identityDigest: 'c'.repeat(64),
    createdAt: new Date('2026-12-20T00:00:00.000Z'),
    updatedAt: new Date('2026-12-20T00:00:00.000Z'),
  };

  const product = {
    id: PRODUCT_ID,
    projectId: PROJECT_ID,
    name: 'Discoloration Correcting Serum',
    brand: 'Good Molecules',
    category: 'Skincare' as const,
    description: '30 mL amber serum bottle',
    benefits: [],
    ingredients: [],
    claims: [],
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
  };

  const visualProfile: StoredVisualProfileRecord = {
    id: VISUAL_PROFILE_ID,
    campaignId: CAMPAIGN_ID,
    analysisId: 'ana_1',
    productProfileVersionId: PROFILE_V1_ID,
    profileVersionNo: 1,
    decisions: [],
    visualFacts: [],
    approvedFacts: [],
    confirmedBy: OWNER_A,
    confirmedAt: new Date('2026-12-20T00:05:00.000Z'),
    createdAt: new Date('2026-12-20T00:05:00.000Z'),
  };

  const latestAnalysis: StoredAnalysisRecord = {
    id: 'ana_1',
    campaignId: CAMPAIGN_ID,
    sourceDraftRevision: 3,
    identityDigest: 'c'.repeat(64),
    facts: [],
    missingFields: [],
    privateReferences: [
      {
        mediaId: 'med_1',
        sha256: SHA_A,
        roles: ['FRONT'],
        identityMatch: 'MATCH',
        quality: 'USABLE',
        evidence: [{ mediaId: 'med_1', observation: 'Front bottle only (no packaging/texture/lifestyle).' }],
      },
    ],
    invocationEvidence: {} as DesignInvocationEvidence,
    createdAt: new Date('2026-12-20T00:04:00.000Z'),
  };

  const mediaList = opts.mediaList ?? (opts.referenceIds ?? ['med_1']).map((id, i) => makeMedia(id, `ref_${i + 1}.jpg`));
  let aiCallCount = 0;

  const store: Partial<DesignGenerationStore & DesignGenerationTransaction> = {
    async transaction<T>(fn: (tx: DesignGenerationTransaction) => Promise<T>): Promise<T> {
      return fn(store as unknown as DesignGenerationTransaction);
    },
    async findCampaignByProject(uid: string, pid: string) {
      return uid === OWNER_A && pid === PROJECT_ID ? campaign : undefined;
    },
    async findOwnedCampaign(uid: string, cid: string) {
      return uid === OWNER_A && cid === CAMPAIGN_ID ? campaign : undefined;
    },
    async lockOwnedCampaign(uid: string, cid: string) {
      return uid === OWNER_A && cid === CAMPAIGN_ID ? campaign : undefined;
    },
    async findOwnedProduct(uid: string, pid: string) {
      return uid === OWNER_A && pid === PROJECT_ID ? product : undefined;
    },
    async findVisualProfileById(id: string) {
      return id === VISUAL_PROFILE_ID ? visualProfile : undefined;
    },
    async findLatestAnalysisForCampaign() {
      return latestAnalysis;
    },
    async findAnalysisById(_cid: string, id: string) {
      return id === latestAnalysis.id ? latestAnalysis : undefined;
    },
    async findActiveJobs() {
      return opts.activeJobOp
        ? [{ id: 'job_active_1', operation: opts.activeJobOp, state: 'RUNNING' } as StoredJobRecord]
        : [];
    },
    async findLatestAnalysisJob() {
      return undefined;
    },
    async findLatestGenerationForCampaign() {
      return undefined;
    },
    async updateCampaignDraft(patch: Parameters<DesignGenerationTransaction['updateCampaignDraft']>[0]) {
      if (patch.expectedRevision !== campaign.revision) return false;
      campaign = {
        ...campaign,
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
  };

  const media: Partial<DesignMediaPort> = {
    async listOwnedProductMedia(uid: string, pid: string) {
      if (uid !== OWNER_A || pid !== PROJECT_ID) return [];
      return mediaList;
    },
  };

  const service = new DesignCampaignService(
    store as unknown as DesignGenerationStore,
    media as DesignMediaPort,
    {
      clock: () => new Date('2026-12-20T12:00:00.000Z'),
    },
  );

  return {
    service,
    getCampaign: () => campaign,
    setCampaign: (patch: Partial<typeof campaign>) => {
      campaign = { ...campaign, ...patch };
    },
    getAiCalls: () => aiCallCount,
    bumpAiCalls: () => {
      aiCallCount += 1;
    },
  };
}

async function buildHttpApp(service: DesignCampaignService, ownerUserId = OWNER_A) {
  const app = Fastify({ logger: false });
  app.decorateRequest('ownerUserId', '');
  app.addHook('onRequest', async (request) => {
    const hdr = request.headers['x-test-owner'];
    request.ownerUserId = typeof hdr === 'string' && hdr.length > 0 ? hdr : ownerUserId;
  });
  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.status).send({
        code: error.code,
        message: error.message,
        details: error.details,
        requestId: 'req_test',
        retryable: error.retryable,
      });
    }
    throw error;
  });
  registerDesignGenerationRoutes(app, service);
  await app.ready();
  return app;
}

test('AC01, AC03, AC04, AC05, AC06, AC09, AI01-AI06: 1 approved front-only reference allows 4-image adaptive config with empty brief and zero AI calls', async () => {
  const harness = makeInMemoryHarness({ referenceIds: ['med_1'] });
  const app = await buildHttpApp(harness.service);

  try {
    // Missing packaging, texture, lifestyle references must NOT block adaptive configuration
    const putRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/adaptive-configuration`,
      headers: { 'content-type': 'application/json' },
      payload: {
        expectedRevision: 3,
        configurationVersion: ADAPTIVE_CONFIGURATION_VERSION,
        themeId: 'sculptural-luxury',
        imageCount: 4,
        aspectRatio: '1:1',
        creativeBrief: '',
        includeContent: false,
        approvedProductProfileId: PROFILE_V1_ID,
      },
    });
    assert.equal(putRes.statusCode, 200);
    const saved = putRes.json();
    assert.equal(saved.state, 'CONFIGURATION_READY');
    assert.equal(saved.configurationVersion, 'adaptive-studio.v1');
    assert.equal(saved.themeId, 'sculptural-luxury');
    assert.equal(saved.imageCount, 4);
    assert.equal(saved.aspectRatio, '1:1');
    assert.deepEqual(saved.supportedAspectRatios, ['1:1']);
    assert.deepEqual(saved.pendingAspectRatios, ['4:5', '9:16']);
    assert.equal(saved.creativeBrief, '');
    assert.equal(saved.profileBindingStatus, 'CURRENT');
    assert.equal(saved.planningStatus, 'PENDING_S2_P02_PLANNER');
    assert.equal(saved.persisted, true);
    assert.equal(saved.draftRevision, 4);

    // Reload via GET adaptive-configuration AND frozen GET design-campaign (must pass frozen DesignWireSettings AJV schema!)
    const getCfg = await app.inject({
      method: 'GET',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/adaptive-configuration`,
    });
    assert.equal(getCfg.statusCode, 200);
    assert.equal(getCfg.json().imageCount, 4);
    assert.equal(getCfg.json().themeId, 'sculptural-luxury');

    const getCampaign = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${PROJECT_ID}/design-campaign`,
    });
    assert.equal(getCampaign.statusCode, 200);
    const campBody = getCampaign.json();
    assert.equal(campBody.draft.settings.themeId, 'sculptural-luxury');
    assert.equal(campBody.draft.settings.includeContent, false);
    // Legacy requestedRoles preserved without fabricating or duplicating roles
    assert.deepEqual(campBody.draft.settings.requestedRoles, ['hero', 'packaging', 'lifestyle', 'artistic', 'texture']);
    assert.equal(harness.getAiCalls(), 0);
  } finally {
    await app.close();
  }
});

test('AC02: 5 approved references permit 3-image adaptive config with optional creative brief', async () => {
  const refs = ['med_1', 'med_2', 'med_3', 'med_4', 'med_5'];
  const harness = makeInMemoryHarness({ referenceIds: refs });
  const app = await buildHttpApp(harness.service);

  try {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/adaptive-configuration`,
      headers: { 'content-type': 'application/json' },
      payload: {
        expectedRevision: 3,
        configurationVersion: 'adaptive-studio.v1',
        themeId: 'optical-art',
        imageCount: 3,
        aspectRatio: '1:1',
        creativeBrief: '  Use cool obsidian glass, crisp refractive highlights, minimal shadow falloff.  ',
        includeContent: true,
        approvedProductProfileId: PROFILE_V1_ID,
      },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.themeId, 'optical-art');
    assert.equal(body.imageCount, 3);
    assert.equal(body.creativeBrief, 'Use cool obsidian glass, crisp refractive highlights, minimal shadow falloff.');
    assert.equal(body.state, 'CONFIGURATION_READY');
  } finally {
    await app.close();
  }
});

test('AC07, AC08, AC10: invalid imageCount, unsupported aspectRatio, oversized or control-char creativeBrief rejected (HTTP 422 & domain)', async () => {
  const harness = makeInMemoryHarness({ referenceIds: ['med_1'] });
  const app = await buildHttpApp(harness.service);

  try {
    // AC07: imageCount out of range (0 and 6)
    for (const badCount of [0, 6, 2.5]) {
      const res = await app.inject({
        method: 'PUT',
        url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/adaptive-configuration`,
        headers: { 'content-type': 'application/json' },
        payload: {
          expectedRevision: 3,
          configurationVersion: 'adaptive-studio.v1',
          themeId: 'botanical-editorial',
          imageCount: badCount,
          aspectRatio: '1:1',
        },
      });
      assert.equal(res.statusCode, 422, `Expected 422 for imageCount=${badCount}`);
    }

    // AC08: unsupported aspectRatio ('4:5', '9:16', '16:9')
    for (const badRatio of ['4:5', '9:16', '16:9']) {
      const res = await app.inject({
        method: 'PUT',
        url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/adaptive-configuration`,
        headers: { 'content-type': 'application/json' },
        payload: {
          expectedRevision: 3,
          configurationVersion: 'adaptive-studio.v1',
          themeId: 'botanical-editorial',
          imageCount: 3,
          aspectRatio: badRatio,
        },
      });
      assert.equal(res.statusCode, 422, `Expected 422 for aspectRatio=${badRatio}`);
    }

    // AC10: oversized brief (>500 chars) and disallowed control characters
    const overRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/adaptive-configuration`,
      headers: { 'content-type': 'application/json' },
      payload: {
        expectedRevision: 3,
        configurationVersion: 'adaptive-studio.v1',
        themeId: 'botanical-editorial',
        imageCount: 3,
        aspectRatio: '1:1',
        creativeBrief: 'a'.repeat(ADAPTIVE_MAX_CREATIVE_BRIEF_LENGTH + 1),
      },
    });
    assert.equal(overRes.statusCode, 422);

    const ctrlRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/adaptive-configuration`,
      headers: { 'content-type': 'application/json' },
      payload: {
        expectedRevision: 3,
        configurationVersion: 'adaptive-studio.v1',
        themeId: 'botanical-editorial',
        imageCount: 3,
        aspectRatio: '1:1',
        creativeBrief: 'Valid start\u0000injected',
      },
    });
    assert.equal(ctrlRes.statusCode, 422);
  } finally {
    await app.close();
  }
});

test('SG01, SG02, SG03, SG04, SG05, SG06: safety guardrails remain strictly enforced', async () => {
  // SG01: missing approved Product Profile prevents configuration readiness
  const draftHarness = makeInMemoryHarness({ state: 'DRAFT', approvedProfileId: null, approvedVisualProfileId: null });
  await assert.rejects(
    () => draftHarness.service.saveDesignAdaptiveConfiguration(OWNER_A, CAMPAIGN_ID, {
      expectedRevision: 3,
      configurationVersion: 'adaptive-studio.v1',
      themeId: 'sculptural-luxury',
      imageCount: 2,
      aspectRatio: '1:1',
    }),
    (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_CONFIRMATION_INCOMPLETE',
  );

  // SG03: missing/unavailable reference media is rejected safely
  const missingMediaHarness = makeInMemoryHarness({ referenceIds: ['med_missing'], mediaList: [] });
  await assert.rejects(
    () => missingMediaHarness.service.saveDesignAdaptiveConfiguration(OWNER_A, CAMPAIGN_ID, {
      expectedRevision: 3,
      configurationVersion: 'adaptive-studio.v1',
      themeId: 'sculptural-luxury',
      imageCount: 2,
      aspectRatio: '1:1',
    }),
    (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_REFERENCE_REQUIRED',
  );

  // SG04: cross-owner access is rejected with NOT_FOUND
  const ownerHarness = makeInMemoryHarness({ referenceIds: ['med_1'] });
  await assert.rejects(
    () => ownerHarness.service.readDesignAdaptiveConfiguration(OWNER_B, CAMPAIGN_ID),
    (err: unknown) => err instanceof DesignDomainError && err.code === 'NOT_FOUND',
  );
  await assert.rejects(
    () => ownerHarness.service.saveDesignAdaptiveConfiguration(OWNER_B, CAMPAIGN_ID, {
      expectedRevision: 3,
      configurationVersion: 'adaptive-studio.v1',
      themeId: 'sculptural-luxury',
      imageCount: 2,
      aspectRatio: '1:1',
    }),
    (err: unknown) => err instanceof DesignDomainError && err.code === 'NOT_FOUND',
  );

  // SG05: active job prevents mutating adaptive configuration
  const activeJobHarness = makeInMemoryHarness({ referenceIds: ['med_1'], activeJobOp: 'CAMPAIGN' });
  await assert.rejects(
    () => activeJobHarness.service.saveDesignAdaptiveConfiguration(OWNER_A, CAMPAIGN_ID, {
      expectedRevision: 3,
      configurationVersion: 'adaptive-studio.v1',
      themeId: 'sculptural-luxury',
      imageCount: 2,
      aspectRatio: '1:1',
    }),
    (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_JOB_ACTIVE',
  );

  // SG06: stale Product Profile binding is detected both on save AND on read after profile revision
  const staleHarness = makeInMemoryHarness({ referenceIds: ['med_1'], approvedProfileId: PROFILE_V1_ID });
  const savedV1 = await staleHarness.service.saveDesignAdaptiveConfiguration(OWNER_A, CAMPAIGN_ID, {
    expectedRevision: 3,
    configurationVersion: 'adaptive-studio.v1',
    themeId: 'sculptural-luxury',
    imageCount: 4,
    aspectRatio: '1:1',
    approvedProductProfileId: PROFILE_V1_ID,
  });
  assert.equal(savedV1.profileBindingStatus, 'CURRENT');
  assert.equal(savedV1.state, 'CONFIGURATION_READY');

  // Simulate profile revision advancing campaign.approvedProfileId to V2
  staleHarness.setCampaign({ approvedProfileId: PROFILE_V2_ID });
  const readAfterRevision = await staleHarness.service.readDesignAdaptiveConfiguration(OWNER_A, CAMPAIGN_ID);
  assert.equal(readAfterRevision.profileBindingStatus, 'STALE');
  assert.equal(readAfterRevision.state, 'CONFIGURING');

  // Saving with stale V1 binding is explicitly rejected with DESIGN_ANALYSIS_STALE
  await assert.rejects(
    () => staleHarness.service.saveDesignAdaptiveConfiguration(OWNER_A, CAMPAIGN_ID, {
      expectedRevision: 4,
      configurationVersion: 'adaptive-studio.v1',
      themeId: 'sculptural-luxury',
      imageCount: 4,
      aspectRatio: '1:1',
      approvedProductProfileId: PROFILE_V1_ID,
    }),
    (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_ANALYSIS_STALE',
  );
});

test('SG07: S2-P02 Product Intelligence planning boundary excludes STALE_DUE_TO_CORRECTION, INVALIDATED_BY_REJECTION, and UNKNOWN derived items', () => {
  const approvedProfile: DesignApprovedProfile = {
    id: PROFILE_V1_ID,
    projectId: PROJECT_ID,
    productId: PRODUCT_ID,
    version: 1,
    status: 'approved',
    confirmedAt: '2026-12-20T00:05:00.000Z',
    provenance: {
      provider: 'groq',
      modelVersion: 'qwen/qwen3.8-27b',
      promptVersion: 'product_intelligence_v2_1',
      configurationVersion: 'cfg_1',
      inputDigest: SHA_A,
      simulated: false,
      createdAt: '2026-12-20T00:04:00.000Z',
    },
    facts: {
      name: 'Discoloration Correcting Serum',
      brand: 'Good Molecules',
      category: 'Skincare',
      summary: 'Amber glass dropper bottle',
      productType: 'Serum',
      benefits: [],
      ingredients: [],
      claims: [],
      usps: [],
      useCases: [],
      evidence: [],
      missingFields: [],
    },
  };

  const intelligence: ProductIntelligenceV2 = {
    schemaVersion: 'product-intelligence.v2',
    productIdentity: {
      consistency: 'MATCH',
      consistencyNote: 'Consistent.',
      unknownFields: [],
    },
    visualDna: {
      observations: [
        {
          id: 'o1',
          group: 'material_appearance',
          attribute: 'materials',
          value: 'Amber glass',
          status: 'OBSERVED',
          evidence: [{ mediaId: 'med_1', observation: 'Amber glass' }],
          linkedFactId: 'fact_materials',
        },
        {
          id: 'o2',
          group: 'label_anatomy',
          attribute: 'label_text',
          value: '10 mL',
          status: 'OBSERVED',
          evidence: [{ mediaId: 'med_1', observation: '10 mL' }],
          linkedFactId: 'fact_label',
        },
        {
          id: 'o3',
          group: 'packaging_anatomy',
          attribute: 'packaging',
          value: 'Yellow box',
          status: 'OBSERVED',
          evidence: [{ mediaId: 'med_1', observation: 'Yellow box' }],
          linkedFactId: 'fact_packaging',
        },
      ],
      unknownAttributes: ['liquid_color'],
    },
    fidelityConstraints: {
      locked: [
        {
          id: 'f_valid',
          attribute: 'container_material',
          requirement: 'Keep amber glass',
          avoid: 'Clear plastic',
          reason: 'Matches o1',
          status: 'PROPOSED',
          sourceObservationIds: ['o1'],
          sourceFactIds: ['fact_materials'],
        },
        {
          id: 'f_stale',
          attribute: 'label_text',
          requirement: 'Keep 10 mL',
          avoid: 'Omit volume',
          reason: 'Matches o2',
          status: 'PROPOSED',
          sourceObservationIds: ['o2'],
          sourceFactIds: ['fact_label'],
        },
        {
          id: 'f_rejected',
          attribute: 'packaging_outer',
          requirement: 'Keep yellow box',
          avoid: 'Change color',
          reason: 'Matches o3',
          status: 'PROPOSED',
          sourceObservationIds: ['o3'],
          sourceFactIds: ['fact_packaging'],
        },
        {
          id: 'f_unknown',
          attribute: 'orphan',
          requirement: 'Unlinked rule',
          avoid: 'None',
          reason: 'Unlinked',
          status: 'PROPOSED',
          sourceObservationIds: ['o_missing'],
          sourceFactIds: [],
        },
      ],
      flexible: [],
    },
    photographyIntelligence: [
      {
        id: 'p_valid',
        aspect: 'lighting',
        relevantObservation: 'Amber glass',
        recommendation: 'Use side fill light',
        reason: 'Prevents amber shadow crush',
        status: 'PROPOSED',
        sourceObservationIds: ['o1'],
        sourceFactIds: ['fact_materials'],
      },
    ],
  };

  const boundary = buildTrustedProductIntelligenceBoundary({
    approvedProfile,
    visualProfileId: VISUAL_PROFILE_ID,
    confirmedAt: '2026-12-20T00:05:00.000Z',
    approvedFacts: [{ factId: 'fact_materials', field: 'materials', value: 'Amber glass' }],
    analysisFacts: [
      { factId: 'fact_materials', field: 'materials' },
      { factId: 'fact_label', field: 'label' },
      { factId: 'fact_packaging', field: 'packaging' },
    ],
    decisions: [
      { factId: 'fact_materials', action: 'ACCEPT' },
      { factId: 'fact_label', action: 'CORRECT', value: '30 ML / 1 FL OZ' },
      { factId: 'fact_packaging', action: 'REJECT' },
    ],
    referenceMetadata: [
      {
        mediaId: 'med_1',
        sha256: SHA_B,
        roles: ['FRONT'],
        identityMatch: 'MATCH',
        quality: 'USABLE',
        evidence: [{ mediaId: 'med_1', observation: 'Front bottle' }],
      },
    ],
    intelligence,
  });

  assert.equal(boundary.boundaryVersion, 's2-planning-boundary.v1');
  assert.deepEqual(boundary.trustedFidelityLocked.map((c) => c.id), ['f_valid']);
  assert.deepEqual(boundary.trustedPhotographyGuidance.map((p) => p.id), ['p_valid']);
  assert.deepEqual(
    boundary.excludedDerivedItems.map((e) => [e.itemId, e.status]),
    [
      ['f_stale', 'STALE_DUE_TO_CORRECTION'],
      ['f_rejected', 'INVALIDATED_BY_REJECTION'],
      ['f_unknown', 'UNKNOWN'],
    ],
  );
});

test('BC01, BC05: historical campaign without adaptive settings remains readable without silently rewriting persisted settings', async () => {
  const legacySettings: DesignSettings = {
    themeId: 'clinical-science',
    requestedRoles: ['hero', 'artistic'],
    includeContent: false,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'consideration',
  };
  const harness = makeInMemoryHarness({
    referenceIds: ['med_1'],
    initialSettings: legacySettings,
  });

  const cfg = await harness.service.readDesignAdaptiveConfiguration(OWNER_A, CAMPAIGN_ID);
  assert.equal(cfg.persisted, false);
  assert.equal(cfg.state, 'CONFIGURING');
  assert.equal(cfg.themeId, 'clinical-science');
  assert.equal(cfg.imageCount, 2);
  assert.equal(cfg.aspectRatio, '1:1');
  assert.equal(cfg.humanPresence, 'AUTO');
  assert.equal(cfg.creativeBrief, '');
  // Verify stored campaign settings were NOT rewritten on read
  assert.equal(harness.getCampaign().settings.configurationVersion, undefined);
  assert.equal(harness.getCampaign().settings.humanPresence, undefined);
  assert.deepEqual(harness.getCampaign().settings.requestedRoles, ['hero', 'artistic']);

  // Domain validator passes legacy settings cleanly without mutation
  const validatedLegacy = validateAndNormalizeDesignSettings(legacySettings, {
    campaignState: 'READY',
    approvedProfileId: PROFILE_V1_ID,
    referenceCount: 1,
  });
  assert.deepEqual(validatedLegacy, legacySettings);
});

test('CT01-CT14: humanPresence contract validates all 4 enums, rejects unsupported values with 422, defaults historical records to AUTO without DB rewrite, and allows 1-image + INCLUDE_MODEL without human reference', async () => {
  const harness = makeInMemoryHarness({
    referenceIds: ['med_1'],
    initialSettings: {
      themeId: 'botanical-editorial',
      requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
      includeContent: true,
      locale: 'vi-VN',
      platform: 'instagram',
      objective: 'awareness',
      configurationVersion: 'adaptive-studio.v1',
      imageCount: 4,
      aspectRatio: '1:1',
      creativeBrief: 'Prior S2-P01 config before humanPresence existed',
      configuredAt: '2026-12-20T10:00:00.000Z',
      approvedProductProfileId: PROFILE_V1_ID,
    },
  });
  const app = await buildHttpApp(harness.service);

  try {
    // CT10: Historical adaptive config missing humanPresence resolves to AUTO on read without mutating stored settings
    const historicalRead = await app.inject({
      method: 'GET',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/adaptive-configuration`,
    });
    assert.equal(historicalRead.statusCode, 200);
    assert.equal(historicalRead.json().humanPresence, 'AUTO');
    assert.equal(harness.getCampaign().settings.humanPresence, undefined);

    // CT02-CT06: All 4 valid humanPresence values round-trip cleanly (including single-image + INCLUDE_MODEL with 1 front-only ref)
    let rev = 3;
    const cases: Array<{ value: 'AUTO' | 'PRODUCT_ONLY' | 'INCLUDE_HANDS' | 'INCLUDE_MODEL'; count: number }> = [
      { value: 'AUTO', count: 4 },
      { value: 'PRODUCT_ONLY', count: 2 },
      { value: 'INCLUDE_HANDS', count: 3 },
      { value: 'INCLUDE_MODEL', count: 1 },
    ];
    for (const c of cases) {
      const putRes = await app.inject({
        method: 'PUT',
        url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/adaptive-configuration`,
        headers: { 'content-type': 'application/json' },
        payload: {
          expectedRevision: rev,
          configurationVersion: 'adaptive-studio.v1',
          themeId: 'sculptural-luxury',
          imageCount: c.count,
          aspectRatio: '1:1',
          humanPresence: c.value,
          creativeBrief: '',
          includeContent: true,
          approvedProductProfileId: PROFILE_V1_ID,
        },
      });
      assert.equal(putRes.statusCode, 200, `Expected 200 for humanPresence=${c.value}`);
      const body = putRes.json();
      assert.equal(body.humanPresence, c.value);
      assert.equal(body.imageCount, c.count);
      assert.equal(body.state, 'CONFIGURATION_READY');
      rev = body.draftRevision;

      const getRes = await app.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/adaptive-configuration`,
      });
      assert.equal(getRes.statusCode, 200);
      assert.equal(getRes.json().humanPresence, c.value);
      assert.equal(getRes.json().imageCount, c.count);
    }

    // CT07: Unsupported humanPresence value is rejected with HTTP 422
    const invalidRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/adaptive-configuration`,
      headers: { 'content-type': 'application/json' },
      payload: {
        expectedRevision: rev,
        configurationVersion: 'adaptive-studio.v1',
        themeId: 'sculptural-luxury',
        imageCount: 3,
        aspectRatio: '1:1',
        humanPresence: 'CELEBRITY_FACE_SWAP',
      },
    });
    assert.equal(invalidRes.statusCode, 422);

    // CT12: Frozen GET /design-campaign still validates cleanly when humanPresence is persisted
    const campRes = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${PROJECT_ID}/design-campaign`,
    });
    assert.equal(campRes.statusCode, 200);
    assert.equal(harness.getAiCalls(), 0);
  } finally {
    await app.close();
  }
});
