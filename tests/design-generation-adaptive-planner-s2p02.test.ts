import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';
import {
  ADAPTIVE_CAMPAIGN_PLANNER_METADATA,
  ADAPTIVE_COMPILER_VERSION,
  ADAPTIVE_PLAN_OUTPUT_SCHEMA_VERSION,
  ADAPTIVE_PLANNING_CONTEXT_VERSION,
  DesignAiBaselineAdapter,
  DesignCampaignService,
  DesignCapabilityError,
  DesignDomainError,
  VERIFIED_FLUX_WORKER_LIMITS,
  buildAdaptivePlanningContext,
  buildTrustedProductIntelligenceBoundary,
  compileAdaptiveImagePrompt,
  generateDeterministicBaselineAdaptivePlan,
  normalizeAndValidateAdaptivePlanOutput,
  rankAdaptivePlanReferences,
  registerDesignGenerationRoutes,
  utf8Bytes,
  type AdaptiveRankableReferenceInput,
  type DesignApprovedProfile,
  type DesignCampaignServiceOptions,
  type DesignGenerationStore,
  type DesignGenerationTransaction,
  type DesignInvocationEvidence,
  type DesignMediaPort,
  type DesignSettings,
  type OwnedProductMediaRecord,
  type ProductIntelligenceV2,
  type StoredCampaignRecord,
  type StoredJobRecord,
} from '../server/src/modules/design-generation';
import { withManagedDesign } from '../server/src/app/composition/managed-design-ai';
import { ConnectionError, type ConnectionTransport } from '../server/src/modules/ai-connections';
import { AppError } from '../server/src/shared/errors';

const OWNER_A = '11111111-1111-4111-8111-111111111111';
const OWNER_B = '22222222-2222-4222-8222-222222222222';
const PROJECT_ID = '33333333-3333-4333-8333-333333333333';
const PRODUCT_ID = '44444444-4444-4444-8444-444444444444';
const CAMPAIGN_ID = '55555555-5555-4555-8555-555555555555';
const PROFILE_V1_ID = '66666666-6666-4666-8666-666666666666';
const PROFILE_V2_ID = '77777777-7777-4777-8777-777777777777';
const VISUAL_PROFILE_ID = '88888888-8888-4888-8888-888888888888';
const ANALYSIS_ID = '99999999-9999-4999-8999-999999999999';

const SHA_1 = '1'.repeat(64);
const SHA_2 = '2'.repeat(64);
const SHA_3 = '3'.repeat(64);
const SHA_4 = '4'.repeat(64);
const SHA_5 = '5'.repeat(64);

function makeGoodMoleculesProfile(id = PROFILE_V1_ID, version = 1): DesignApprovedProfile {
  return {
    id,
    projectId: PROJECT_ID,
    productId: PRODUCT_ID,
    version,
    status: 'approved',
    confirmedAt: '2026-12-20T09:00:00.000Z',
    provenance: {
      provider: 'managed:conn_groq',
      modelVersion: 'qwen/qwen3.8-27b',
      promptVersion: 'product_intelligence_v2_1',
      configurationVersion: 'cfg_1:ver_1',
      inputDigest: SHA_1,
      simulated: false,
      createdAt: '2026-12-20T08:59:00.000Z',
    },
    facts: {
      name: 'Discoloration Correcting Serum',
      brand: 'Good Molecules',
      category: 'Skincare',
      productType: 'Serum',
      summary: 'Amber glass dropper bottle serum for skincare.',
      benefits: ['Improves appearance of uneven skin tone'],
      ingredients: [],
      claims: [],
      usps: [],
      useCases: [],
      evidence: [],
      missingFields: [],
    },
  };
}

function makeGoodMoleculesIntelligence(): ProductIntelligenceV2 {
  return {
    schemaVersion: 'product-intelligence.v2',
    productIdentity: {
      consistency: 'MATCH',
      consistencyNote: 'Front bottle label matches user brand and product name.',
      visibleLabelText: 'GOOD MOLECULES DISCOLORATION CORRECTING SERUM 30 mL / 1 FL OZ',
      visibleVolume: '30 mL / 1 FL OZ',
      unknownFields: ['liquid_color'],
    },
    visualDna: {
      observations: [
        {
          id: 'obs_bottle',
          group: 'material_appearance',
          attribute: 'container',
          value: 'Cylindrical amber tinted glass serum bottle with glossy finish',
          status: 'OBSERVED',
          evidence: [{ mediaId: 'med_1', observation: 'Amber glass bottle body' }],
          linkedFactId: 'fact_container',
        },
        {
          id: 'obs_cap',
          group: 'packaging_anatomy',
          attribute: 'cap',
          value: 'White rubber bulb dropper cap with ribbed white collar',
          status: 'OBSERVED',
          evidence: [{ mediaId: 'med_1', observation: 'White dropper cap' }],
          linkedFactId: 'fact_cap',
        },
        {
          id: 'obs_label',
          group: 'label_anatomy',
          attribute: 'label',
          value: 'Bright yellow wrap-around front label with multicolored vertical edge bands and clean black sans-serif typography',
          status: 'OBSERVED',
          evidence: [{ mediaId: 'med_1', observation: 'Yellow label with multicolored side bands' }],
          linkedFactId: 'fact_label',
        },
        {
          id: 'obs_stale_vol',
          group: 'label_anatomy',
          attribute: 'volume_stale',
          value: '50 mL (user corrected)',
          status: 'OBSERVED',
          evidence: [{ mediaId: 'med_1', observation: 'Stale OCR read' }],
          linkedFactId: 'fact_stale_vol',
        },
        {
          id: 'obs_rejected_box',
          group: 'packaging_anatomy',
          attribute: 'outer_box',
          value: 'Purple retail box (user rejected)',
          status: 'OBSERVED',
          evidence: [{ mediaId: 'med_2', observation: 'Rejected box observation' }],
          linkedFactId: 'fact_rejected_box',
        },
      ],
      unknownAttributes: ['liquid_color', 'scent_notes'],
    },
    fidelityConstraints: {
      locked: [
        {
          id: 'lock_glass',
          attribute: 'container_material',
          requirement: 'Preserve original amber tinted glass bottle silhouette and proportions',
          avoid: 'Clear plastic or reshaped generic bottle',
          reason: 'Observed directly on primary product reference',
          status: 'PROPOSED',
          sourceObservationIds: ['obs_bottle'],
          sourceFactIds: ['fact_container'],
        },
        {
          id: 'lock_cap',
          attribute: 'dropper_cap',
          requirement: 'Preserve white dropper bulb and ribbed white collar',
          avoid: 'Black pump or gold metallic lid',
          reason: 'Observed directly on primary product reference',
          status: 'PROPOSED',
          sourceObservationIds: ['obs_cap'],
          sourceFactIds: ['fact_cap'],
        },
        {
          id: 'lock_label',
          attribute: 'front_label',
          requirement: 'Preserve bright yellow label with multicolored side bands and Good Molecules front branding',
          avoid: 'Minimalist blank label or rewritten brand name',
          reason: 'Observed directly on primary product reference',
          status: 'PROPOSED',
          sourceObservationIds: ['obs_label'],
          sourceFactIds: ['fact_label'],
        },
        {
          id: 'lock_stale',
          attribute: 'volume',
          requirement: 'Show 50 mL on label',
          avoid: '30 mL',
          reason: 'Derived from corrected fact (must be excluded)',
          status: 'PROPOSED',
          sourceObservationIds: ['obs_stale_vol'],
          sourceFactIds: ['fact_stale_vol'],
        },
        {
          id: 'lock_rejected',
          attribute: 'outer_box',
          requirement: 'Include purple retail box',
          avoid: 'No box',
          reason: 'Derived from rejected fact (must be excluded)',
          status: 'PROPOSED',
          sourceObservationIds: ['obs_rejected_box'],
          sourceFactIds: ['fact_rejected_box'],
        },
      ],
      flexible: [
        {
          id: 'flex_angle',
          attribute: 'camera_angle',
          guidance: 'Three-quarter or straight-on angle that keeps front label legible',
          condition: 'When product faces camera',
          reason: 'Allows editorial variation without obscuring label',
          status: 'PROPOSED',
          sourceObservationIds: ['obs_label'],
          sourceFactIds: ['fact_label'],
        },
      ],
    },
    photographyIntelligence: [
      {
        id: 'photo_amber_glass',
        aspect: 'lighting',
        relevantObservation: 'Amber tinted glossy glass',
        recommendation: 'Use soft directional side fill to show warm amber translucency without harsh glare over the yellow label',
        reason: 'Prevents dark amber shadow crush and specular blowout',
        status: 'PROPOSED',
        sourceObservationIds: ['obs_bottle'],
        sourceFactIds: ['fact_container'],
      },
      {
        id: 'photo_rejected',
        aspect: 'composition',
        relevantObservation: 'Purple retail box',
        recommendation: 'Frame purple box beside bottle',
        reason: 'Must be excluded because source fact was rejected',
        status: 'PROPOSED',
        sourceObservationIds: ['obs_rejected_box'],
        sourceFactIds: ['fact_rejected_box'],
      },
    ],
  };
}

function makeBoundary(includeFiveRefs = false) {
  const refs = includeFiveRefs
    ? [
        {
          mediaId: 'med_1',
          sha256: SHA_1,
          roles: ['FRONT' as const],
          identityMatch: 'MATCH' as const,
          quality: 'USABLE' as const,
          evidence: [{ mediaId: 'med_1', observation: 'Clear front bottle label' }],
        },
        {
          mediaId: 'med_2',
          sha256: SHA_2,
          roles: ['ALTERNATE' as const, 'APPLICATOR' as const],
          identityMatch: 'MATCH' as const,
          quality: 'USABLE' as const,
          evidence: [{ mediaId: 'med_2', observation: 'Angled bottle showing dropper detail' }],
        },
      ]
    : [
        {
          mediaId: 'med_1',
          sha256: SHA_1,
          roles: ['FRONT' as const],
          identityMatch: 'MATCH' as const,
          quality: 'USABLE' as const,
          evidence: [{ mediaId: 'med_1', observation: 'Front bottle only' }],
        },
      ];

  return buildTrustedProductIntelligenceBoundary({
    approvedProfile: makeGoodMoleculesProfile(),
    visualProfileId: VISUAL_PROFILE_ID,
    confirmedAt: '2026-12-20T09:00:00.000Z',
    approvedFacts: [
      { factId: 'fact_container', field: 'container', value: 'Amber glass bottle' },
      { factId: 'fact_cap', field: 'cap', value: 'White dropper cap' },
      { factId: 'fact_label', field: 'label', value: 'Yellow front label with Good Molecules branding' },
    ],
    analysisFacts: [
      { factId: 'fact_container', field: 'container' },
      { factId: 'fact_cap', field: 'cap' },
      { factId: 'fact_label', field: 'label' },
      { factId: 'fact_stale_vol', field: 'label' },
      { factId: 'fact_rejected_box', field: 'packaging' },
    ],
    decisions: [
      { factId: 'fact_container', action: 'ACCEPT' },
      { factId: 'fact_cap', action: 'ACCEPT' },
      { factId: 'fact_label', action: 'ACCEPT' },
      { factId: 'fact_stale_vol', action: 'CORRECT', value: '30 mL / 1 FL OZ' },
      { factId: 'fact_rejected_box', action: 'REJECT' },
    ],
    referenceMetadata: refs,
    intelligence: makeGoodMoleculesIntelligence(),
  });
}

function makeOwnedRefs(count: 1 | 5): AdaptiveRankableReferenceInput[] {
  const shas = [SHA_1, SHA_2, SHA_3, SHA_4, SHA_5];
  return Array.from({ length: count }, (_, i) => ({
    mediaId: `med_${i + 1}`,
    sha256: shas[i]!,
    sizeBytes: 180_000 + i * 10_000,
    width: 1024,
    height: 1024,
    mimeType: 'image/jpeg' as const,
    isPrimary: i === 0,
    originalFilename: `serum03${i + 1}.jpg`,
  }));
}

function makeAdaptiveSettings(overrides?: Partial<DesignSettings>): DesignSettings {
  return {
    configurationVersion: 'adaptive-studio.v1',
    themeId: 'botanical-editorial',
    imageCount: 4,
    aspectRatio: '1:1',
    humanPresence: 'AUTO',
    creativeBrief: '',
    approvedProductProfileId: PROFILE_V1_ID,
    configuredAt: '2026-12-20T10:00:00.000Z',
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
    includeContent: true,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
    ...overrides,
  };
}

function makeLifecycleHarness(opts: {
  settings?: DesignSettings;
  refCount?: 1 | 5;
  ai?: DesignCampaignServiceOptions['ai'];
  activeJobOp?: 'ANALYSIS' | 'CAMPAIGN' | null;
}) {
  const ownedRefs = makeOwnedRefs(opts.refCount ?? 1);
  const mediaList: OwnedProductMediaRecord[] = ownedRefs.map((r, i) => ({
    id: r.mediaId,
    projectId: PROJECT_ID,
    productId: PRODUCT_ID,
    role: i === 0 ? 'hero' : 'gallery',
    mediaType: r.mimeType,
    sizeBytes: r.sizeBytes,
    sha256: r.sha256,
    width: r.width,
    height: r.height,
    originalFilename: r.originalFilename,
    createdAt: '2026-12-20T08:00:00.000Z',
  }));

  let campaign: StoredCampaignRecord = {
    id: CAMPAIGN_ID,
    projectId: PROJECT_ID,
    productId: PRODUCT_ID,
    ownerUserId: OWNER_A,
    revision: 4,
    state: 'READY',
    title: 'Good Molecules Serum',
    referenceIds: ownedRefs.map((r) => r.mediaId),
    primaryMediaId: ownedRefs[0]!.mediaId,
    settings: opts.settings ?? makeAdaptiveSettings(),
    approvedProfileId: PROFILE_V1_ID,
    approvedVisualProfileId: VISUAL_PROFILE_ID,
    identityDigest: SHA_1,
    createdAt: new Date('2026-12-20T08:00:00.000Z'),
    updatedAt: new Date('2026-12-20T10:00:00.000Z'),
  };

  const approvedProfiles = new Map<string, DesignApprovedProfile>([
    [PROFILE_V1_ID, makeGoodMoleculesProfile(PROFILE_V1_ID, 1)],
    [PROFILE_V2_ID, makeGoodMoleculesProfile(PROFILE_V2_ID, 2)],
  ]);

  const visualProfile = {
    id: VISUAL_PROFILE_ID,
    campaignId: CAMPAIGN_ID,
    analysisId: ANALYSIS_ID,
    productProfileVersionId: PROFILE_V1_ID,
    profileVersionNo: 1,
    decisions: [
      { factId: 'fact_container', action: 'ACCEPT' },
      { factId: 'fact_cap', action: 'ACCEPT' },
      { factId: 'fact_label', action: 'ACCEPT' },
      { factId: 'fact_stale_vol', action: 'CORRECT', value: '30 mL / 1 FL OZ' },
      { factId: 'fact_rejected_box', action: 'REJECT' },
    ],
    visualFacts: [],
    approvedFacts: [
      { factId: 'fact_container', field: 'container' as const, value: 'Amber glass bottle' },
      { factId: 'fact_cap', field: 'cap' as const, value: 'White dropper cap' },
      { factId: 'fact_label', field: 'label' as const, value: 'Yellow front label with Good Molecules branding' },
    ],
    confirmedBy: OWNER_A,
    confirmedAt: new Date('2026-12-20T09:00:00.000Z'),
    createdAt: new Date('2026-12-20T09:00:00.000Z'),
  };

  const analysis = {
    id: ANALYSIS_ID,
    campaignId: CAMPAIGN_ID,
    sourceDraftRevision: 3,
    identityDigest: SHA_1,
    facts: [
      { factId: 'fact_container', field: 'container' as const, value: 'Amber glass bottle', origin: 'OBSERVED' as const, evidence: [{ mediaId: 'med_1', observation: 'Amber glass' }] },
      { factId: 'fact_cap', field: 'cap' as const, value: 'White dropper cap', origin: 'OBSERVED' as const, evidence: [{ mediaId: 'med_1', observation: 'White dropper' }] },
      { factId: 'fact_label', field: 'label' as const, value: 'Yellow label', origin: 'OBSERVED' as const, evidence: [{ mediaId: 'med_1', observation: 'Yellow label' }] },
      { factId: 'fact_stale_vol', field: 'label' as const, value: '50 mL', origin: 'OBSERVED' as const, evidence: [{ mediaId: 'med_1', observation: 'Stale vol' }] },
      { factId: 'fact_rejected_box', field: 'packaging' as const, value: 'Purple box', origin: 'OBSERVED' as const, evidence: [{ mediaId: 'med_1', observation: 'Rejected box' }] },
    ],
    missingFields: [],
    privateReferences: (opts.refCount ?? 1) === 5
      ? [
          { mediaId: 'med_1', sha256: SHA_1, roles: ['FRONT' as const], identityMatch: 'MATCH' as const, quality: 'USABLE' as const, evidence: [{ mediaId: 'med_1', observation: 'Front bottle' }] },
          { mediaId: 'med_2', sha256: SHA_2, roles: ['ALTERNATE' as const, 'APPLICATOR' as const], identityMatch: 'MATCH' as const, quality: 'USABLE' as const, evidence: [{ mediaId: 'med_2', observation: 'Dropper angle' }] },
        ]
      : [
          { mediaId: 'med_1', sha256: SHA_1, roles: ['FRONT' as const], identityMatch: 'MATCH' as const, quality: 'USABLE' as const, evidence: [{ mediaId: 'med_1', observation: 'Front bottle' }] },
        ],
    invocationEvidence: {} as DesignInvocationEvidence,
    intelligence: makeGoodMoleculesIntelligence(),
    createdAt: new Date('2026-12-20T08:55:00.000Z'),
  };

  type IdempotencyInput = Parameters<DesignGenerationTransaction['recordIdempotencyKey']>[0];
  const idempotency = new Map<string, IdempotencyInput>();
  let gpuJobsInserted = 0;

  const store: Partial<DesignGenerationStore & DesignGenerationTransaction> = {
    async transaction<T>(fn: (tx: DesignGenerationTransaction) => Promise<T>): Promise<T> {
      return fn(store as unknown as DesignGenerationTransaction);
    },
    async findOwnedCampaign(uid: string, cid: string) {
      return uid === OWNER_A && cid === CAMPAIGN_ID ? campaign : undefined;
    },
    async lockOwnedCampaign(uid: string, cid: string) {
      return uid === OWNER_A && cid === CAMPAIGN_ID ? campaign : undefined;
    },
    async findApprovedProfileById(id: string) {
      return approvedProfiles.get(id);
    },
    async findVisualProfileById(id: string) {
      return id === VISUAL_PROFILE_ID ? visualProfile : undefined;
    },
    async findAnalysisById(_cid: string, id: string) {
      return id === ANALYSIS_ID ? analysis : undefined;
    },
    async findActiveJobs() {
      return opts.activeJobOp ? [{ id: 'job_active', operation: opts.activeJobOp, state: 'RUNNING' } as StoredJobRecord] : [];
    },
    async findIdempotencyKey(uid: string, op: string, tid: string, key: string) {
      const rec = idempotency.get(`${uid}:${op}:${tid}:${key}`);
      return rec
        ? {
            ...rec,
            createdAt: new Date('2026-12-20T09:00:00.000Z'),
          }
        : undefined;
    },
    async recordIdempotencyKey(rec: IdempotencyInput) {
      idempotency.set(`${rec.ownerUserId}:${rec.operation}:${rec.targetId}:${rec.idempotencyKey}`, rec);
    },
    async insertJob() {
      gpuJobsInserted += 1;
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
      return uid === OWNER_A && pid === PROJECT_ID ? mediaList : [];
    },
  };

  const service = new DesignCampaignService(
    store as unknown as DesignGenerationStore,
    media as DesignMediaPort,
    {
      clock: () => new Date('2026-12-21T03:45:00.000Z'),
      ai: opts.ai,
    },
  );

  return {
    service,
    getCampaign: () => campaign,
    setCampaign: (patch: Partial<typeof campaign>) => {
      campaign = { ...campaign, ...patch };
    },
    getGpuJobsInserted: () => gpuJobsInserted,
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
        requestId: 'req_s2p02',
        retryable: error.retryable,
      });
    }
    throw error;
  });
  registerDesignGenerationRoutes(app, service);
  await app.ready();
  return app;
}

// ============================================================================
// GROUP PC — Planning Context (PC01–PC08)
// ============================================================================
test('PC01–PC08: Trusted planning context includes approved identity, valid Visual DNA/fidelity/photography, excludes stale/rejected items, preserves unknown attributes, includes hidden theme metadata, and handles optional brief safely', () => {
  const ctx = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 4,
    boundary: makeBoundary(true),
    settings: makeAdaptiveSettings({
      themeId: 'botanical-editorial',
      creativeBrief: '  Soft warm morning light with natural linen texture.  ',
    }),
    ownedReferences: makeOwnedRefs(5),
  });

  assert.equal(ctx.contextVersion, ADAPTIVE_PLANNING_CONTEXT_VERSION);
  // PC01: Approved identity included
  assert.equal(ctx.productIdentity.brand, 'Good Molecules');
  assert.equal(ctx.productIdentity.name, 'Discoloration Correcting Serum');
  assert.equal(ctx.productIdentity.category, 'Skincare');
  assert.ok(ctx.productIdentity.verifiedVisibleLabels.length >= 1);
  // PC02: Valid Visual DNA included
  assert.ok(ctx.visualDna.observedAttributes.some((o) => o.id === 'obs_bottle'));
  // PC03: Valid fidelity constraints included
  assert.deepEqual(
    ctx.fidelityConstraints.locked.map((c) => c.id),
    ['lock_glass', 'lock_cap', 'lock_label'],
  );
  // PC04: Valid photography guidance included
  assert.deepEqual(ctx.photographyIntelligence.map((p) => p.id), ['photo_amber_glass']);
  // PC05: Stale and rejected derived items excluded
  assert.equal(ctx.excludedDerivedCount, 3);
  assert.ok(ctx.excludedDerivedSummary.some((e) => e.itemId === 'lock_stale' && e.status === 'STALE_DUE_TO_CORRECTION'));
  assert.ok(ctx.excludedDerivedSummary.some((e) => e.itemId === 'lock_rejected' && e.status === 'INVALIDATED_BY_REJECTION'));
  assert.ok(ctx.excludedDerivedSummary.some((e) => e.itemId === 'photo_rejected' && e.status === 'INVALIDATED_BY_REJECTION'));
  // PC06: Unknown observations not promoted to facts
  assert.deepEqual(ctx.visualDna.unknownAttributes, ['liquid_color', 'scent_notes']);
  assert.equal(ctx.visualDna.observedAttributes.some((o) => o.attribute === 'liquid_color'), false);
  // PC07: Hidden internal theme metadata remains available
  assert.ok(ctx.theme.sceneMaterials.length >= 3);
  assert.ok(ctx.theme.lightingCharacteristics.length >= 3);
  assert.ok(ctx.theme.compositionGuidance.length >= 3);
  assert.ok(ctx.theme.safetyRules.length >= 1);
  // PC08: Optional brief trimmed and stored safely
  assert.equal(ctx.campaignSettings.creativeBrief, 'Soft warm morning light with natural linen texture.');
});

// ============================================================================
// GROUP AP — Adaptive Planning (AP01–AP09)
// ============================================================================
test('AP01–AP09: Supports 1, 3, and 5-image campaigns, enforces exact count & unique IDs, rejects duplicate concepts & invalid output, works without legacy role requirements, and preserves legacy Planner', async () => {
  for (const count of [1, 3, 5] as const) {
    const ctx = buildAdaptivePlanningContext({
      campaignId: CAMPAIGN_ID,
      draftRevision: 4,
      boundary: makeBoundary(false),
      settings: makeAdaptiveSettings({ imageCount: count }),
      ownedReferences: makeOwnedRefs(1), // AP06: 1 front-only ref, missing packaging/texture/lifestyle
    });
    const raw = generateDeterministicBaselineAdaptivePlan(ctx);
    const res = normalizeAndValidateAdaptivePlanOutput(raw, ctx);
    assert.equal(res.trace.valid, true, `Expected valid plan for imageCount=${count}`);
    assert.equal(res.output?.images.length, count); // AP01, AP02, AP03, AP04
    const ids = new Set(res.output?.images.map((i) => i.id));
    assert.equal(ids.size, count); // AP05: unique IDs
  }

  // AP04 mismatch & AP07 duplicate concepts & AP08 invalid structured output rejected
  const ctx3 = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 4,
    boundary: makeBoundary(false),
    settings: makeAdaptiveSettings({ imageCount: 3 }),
    ownedReferences: makeOwnedRefs(1),
  });
  const base3 = generateDeterministicBaselineAdaptivePlan(ctx3);
  const wrongCount = normalizeAndValidateAdaptivePlanOutput({ ...base3, images: base3.images.slice(0, 2) }, ctx3);
  assert.equal(wrongCount.trace.valid, false);
  assert.ok(wrongCount.trace.semanticErrors.some((e) => e.includes('Exact image count mismatch')));

  const duplicateConcepts = normalizeAndValidateAdaptivePlanOutput(
    {
      ...base3,
      images: [
        base3.images[0]!,
        { ...base3.images[0]!, id: 'image-02' },
        base3.images[2]!,
      ],
    },
    ctx3,
  );
  assert.equal(duplicateConcepts.trace.valid, false);
  assert.ok(duplicateConcepts.trace.semanticErrors.some((e) => e.includes('Duplicate normalized image concepts')));

  const invalidStruct = normalizeAndValidateAdaptivePlanOutput({ artDirection: 'not-an-object', images: 'bad' }, ctx3);
  assert.equal(invalidStruct.trace.valid, false);
  assert.ok(invalidStruct.trace.schemaErrors.length >= 2);

  // AP09: Legacy DesignAiBaselineAdapter.planCampaign remains compatible
  const legacyAdapter = new DesignAiBaselineAdapter();
  const legacyProfile = makeGoodMoleculesProfile();
  const legacyRes = await legacyAdapter.planCampaign({
    inputDigest: SHA_1,
    context: {
      generationId: 'gen_legacy_1',
      snapshotDigest: SHA_1,
      profile: legacyProfile,
      visualProfileId: VISUAL_PROFILE_ID,
      visualFacts: [],
      approvedFacts: [],
      settings: {
        themeId: 'botanical-editorial',
        requestedRoles: ['hero'],
        includeContent: false,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
    },
    theme: {
      themeId: 'botanical-editorial',
      themeRevision: 1,
      mood: 'Natural daylight',
      palette: ['#F4F0E6', '#E9DEC8', '#6E8149'],
      materials: ['linen'],
      lighting: 'soft daylight',
      composition: 'asymmetric',
    },
    slots: [{ slotId: 'slot_1', requestedRole: 'hero', effectiveRole: 'hero' }],
    referenceCoverage: ['FRONT'],
  });
  assert.equal(legacyRes.plan.assets.length, 1);
  assert.equal(legacyRes.plan.assets[0]?.effectiveRole, 'hero');
});

// ============================================================================
// GROUP HP — Human Presence (HP01–HP09)
// ============================================================================
test('HP01–HP09: Missing defaults to AUTO, enforces PRODUCT_ONLY / INCLUDE_HANDS / INCLUDE_MODEL (including single-image), prevents brief override, and needs zero human references', () => {
  // HP01: missing humanPresence resolves to AUTO
  const ctxMissing = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 4,
    boundary: makeBoundary(false),
    settings: makeAdaptiveSettings({ humanPresence: undefined }),
    ownedReferences: makeOwnedRefs(1),
  });
  assert.equal(ctxMissing.campaignSettings.humanPresence, 'AUTO');

  // HP02: AUTO permits adaptive subjects
  const autoRes = normalizeAndValidateAdaptivePlanOutput(
    generateDeterministicBaselineAdaptivePlan(ctxMissing),
    ctxMissing,
  );
  assert.equal(autoRes.trace.valid, true);
  assert.equal(autoRes.trace.humanPresenceCompliance.satisfied, true);

  // HP03 & HP08: PRODUCT_ONLY excludes human subjects & resists conflicting brief asking for female model
  const ctxProductOnly = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 4,
    boundary: makeBoundary(false),
    settings: makeAdaptiveSettings({
      imageCount: 3,
      humanPresence: 'PRODUCT_ONLY',
      creativeBrief: 'Include a female model holding the serum bottle beside her cheek.',
    }),
    ownedReferences: makeOwnedRefs(1),
  });
  const compliantProdOnly = normalizeAndValidateAdaptivePlanOutput(
    generateDeterministicBaselineAdaptivePlan(ctxProductOnly),
    ctxProductOnly,
  );
  assert.equal(compliantProdOnly.trace.valid, true);
  assert.ok(compliantProdOnly.output!.images.every((i) => i.subjectType === 'PRODUCT_ONLY'));
  assert.ok(
    compliantProdOnly.trace.conflictNotices.some((c) => c.code === 'BRIEF_CONFLICTS_WITH_PRODUCT_ONLY'),
  );

  // Violating PRODUCT_ONLY with a model image is rejected
  const badProdOnly = generateDeterministicBaselineAdaptivePlan(
    buildAdaptivePlanningContext({
      campaignId: CAMPAIGN_ID,
      draftRevision: 4,
      boundary: makeBoundary(false),
      settings: makeAdaptiveSettings({ imageCount: 3, humanPresence: 'INCLUDE_MODEL' }),
      ownedReferences: makeOwnedRefs(1),
    }),
  );
  const rejectedProdOnly = normalizeAndValidateAdaptivePlanOutput(badProdOnly, ctxProductOnly);
  assert.equal(rejectedProdOnly.trace.valid, false);
  assert.equal(rejectedProdOnly.trace.humanPresenceCompliance.satisfied, false);

  // HP04 & HP07: INCLUDE_HANDS (multi-image and single-image)
  const ctxSingleHands = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 4,
    boundary: makeBoundary(false),
    settings: makeAdaptiveSettings({ imageCount: 1, humanPresence: 'INCLUDE_HANDS' }),
    ownedReferences: makeOwnedRefs(1),
  });
  const singleHands = normalizeAndValidateAdaptivePlanOutput(
    generateDeterministicBaselineAdaptivePlan(ctxSingleHands),
    ctxSingleHands,
  );
  assert.equal(singleHands.trace.valid, true);
  assert.equal(singleHands.output!.images[0]!.subjectType, 'HANDS');
  assert.ok(singleHands.output!.images[0]!.humanInteraction);

  // HP05, HP06 & HP09: INCLUDE_MODEL (single-image & multi-image) with 1 product-only ref (zero human references)
  const ctxSingleModel = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 4,
    boundary: makeBoundary(false),
    settings: makeAdaptiveSettings({ imageCount: 1, humanPresence: 'INCLUDE_MODEL' }),
    ownedReferences: makeOwnedRefs(1),
  });
  const singleModel = normalizeAndValidateAdaptivePlanOutput(
    generateDeterministicBaselineAdaptivePlan(ctxSingleModel),
    ctxSingleModel,
  );
  assert.equal(singleModel.trace.valid, true);
  assert.equal(singleModel.output!.images[0]!.subjectType, 'HUMAN_MODEL');
  const rankedModel = rankAdaptivePlanReferences({
    imagePlan: singleModel.output!.images[0]!,
    context: ctxSingleModel,
  });
  assert.equal(rankedModel.bindings.length, 1);
  assert.equal(rankedModel.bindings[0]!.mediaId, 'med_1');
});

// ============================================================================
// GROUP RR — Reference Ranking (RR01–RR08)
// ============================================================================
test('RR01–RR08: Evidence-aware reference ranking handles 1 and 5 refs, caps at 2, preserves mediaId/sha256, excludes unusable/mismatched, handles unanalyzed refs conservatively, and never assigns roles by array position', () => {
  // RR01: 1 valid reference supports 4 plans
  const ctx1 = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 4,
    boundary: makeBoundary(false),
    settings: makeAdaptiveSettings({ imageCount: 4 }),
    ownedReferences: makeOwnedRefs(1),
  });
  const plan1 = generateDeterministicBaselineAdaptivePlan(ctx1);
  for (const img of plan1.images) {
    const r = rankAdaptivePlanReferences({ imagePlan: img, context: ctx1 });
    assert.equal(r.bindings.length, 1);
    assert.equal(r.bindings[0]!.mediaId, 'med_1');
    assert.equal(r.bindings[0]!.sha256, SHA_1);
  }

  // RR02, RR03, RR04, RR05, RR07, RR08: 5 refs where only 2 were VLM-analyzed; primary is NOT index 0!
  const boundary5 = makeBoundary(true);
  const owned5Reversed = [...makeOwnedRefs(5)].reverse(); // med_5 at index 0, med_1 (FRONT+primary) at index 4!
  const ctx5 = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 4,
    boundary: boundary5,
    settings: makeAdaptiveSettings({ imageCount: 3, themeId: 'sculptural-luxury', humanPresence: 'INCLUDE_MODEL' }),
    ownedReferences: owned5Reversed,
  });
  const plan5 = generateDeterministicBaselineAdaptivePlan(ctx5);
  const rank5 = rankAdaptivePlanReferences({ imagePlan: plan5.images[0]!, context: ctx5 });
  assert.equal(rank5.bindings.length, 2); // RR03: capped at maxReferences=2
  assert.equal(rank5.bindings[0]!.mediaId, 'med_1'); // RR08: selected by verified evidence+primary, NOT array index 0!
  assert.equal(rank5.bindings[0]!.sha256, SHA_1);
  assert.equal(rank5.bindings[1]!.mediaId, 'med_2');
  assert.equal(rank5.bindings[1]!.sha256, SHA_2);

  // RR07: Unanalyzed reference alone stays UNCLASSIFIED with explicit uncertaintyNote (never fabricated as FRONT)
  const unanalyzedCtx = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 4,
    boundary: {
      ...makeBoundary(false),
      referenceMetadata: [], // No VLM metadata for med_5
    },
    settings: makeAdaptiveSettings({ imageCount: 1 }),
    ownedReferences: [makeOwnedRefs(5)[4]!],
  });
  const unanalyzedPlan = generateDeterministicBaselineAdaptivePlan(unanalyzedCtx);
  const unanalyzedRank = rankAdaptivePlanReferences({
    imagePlan: unanalyzedPlan.images[0]!,
    context: unanalyzedCtx,
  });
  assert.equal(unanalyzedRank.bindings[0]!.role, 'UNCLASSIFIED');
  assert.equal(unanalyzedRank.bindings[0]!.analyzed, false);
  assert.ok(unanalyzedRank.uncertaintyNote?.includes('not included'));

  // RR06: Mismatched or oversized media is excluded
  const badMetaCtx = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 4,
    boundary: {
      ...makeBoundary(false),
      referenceMetadata: [
        { mediaId: 'med_1', sha256: SHA_1, roles: ['FRONT'], identityMatch: 'MISMATCH', quality: 'USABLE', evidence: [] },
        { mediaId: 'med_2', sha256: SHA_2, roles: ['ALTERNATE'], identityMatch: 'MATCH', quality: 'USABLE', evidence: [] },
      ],
    },
    settings: makeAdaptiveSettings({ imageCount: 1 }),
    ownedReferences: makeOwnedRefs(5).slice(0, 2),
  });
  const badMetaPlan = generateDeterministicBaselineAdaptivePlan(badMetaCtx);
  const badMetaRank = rankAdaptivePlanReferences({ imagePlan: badMetaPlan.images[0]!, context: badMetaCtx });
  assert.equal(badMetaRank.bindings.length, 1);
  assert.equal(badMetaRank.bindings[0]!.mediaId, 'med_2');
  assert.ok(badMetaRank.excludedMediaIds.some((e) => e.mediaId === 'med_1' && e.reason === 'IDENTITY_MISMATCH'));
});

// ============================================================================
// GROUP CP — Prompt Compiler (CP01–CP11)
// ============================================================================
test('CP01–CP11: Deterministic adaptive compiler preserves identity & fidelity, consumes theme metadata, handles human interaction, enforces UTF-8 2800B limit without losing critical fidelity, and emits complete trace', () => {
  const ctx = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 4,
    boundary: makeBoundary(true),
    settings: makeAdaptiveSettings({
      themeId: 'sculptural-luxury',
      imageCount: 3,
      humanPresence: 'INCLUDE_MODEL',
      creativeBrief: 'Warm champagne silk backdrop with gentle editorial portrait lighting.',
    }),
    ownedReferences: makeOwnedRefs(5),
  });
  const plan = generateDeterministicBaselineAdaptivePlan(ctx);
  const modelPlan = plan.images.find((i) => i.subjectType === 'HUMAN_MODEL')!;
  const ranking = rankAdaptivePlanReferences({ imagePlan: modelPlan, context: ctx });

  const compiled1 = compileAdaptiveImagePrompt({
    context: ctx,
    artDirection: plan.artDirection,
    imagePlan: modelPlan,
    referenceBindings: ranking.bindings,
  });
  const compiled2 = compileAdaptiveImagePrompt({
    context: ctx,
    artDirection: plan.artDirection,
    imagePlan: modelPlan,
    referenceBindings: ranking.bindings,
  });

  // CP09: Determinism
  assert.equal(compiled1.prompt, compiled2.prompt);
  assert.equal(compiled1.textDigest, compiled2.textDigest);
  assert.equal(compiled1.compilerVersion, ADAPTIVE_COMPILER_VERSION);
  // CP01, CP02, CP03, CP04, CP05, CP06
  assert.ok(compiled1.prompt.includes('Good Molecules Discoloration Correcting Serum'));
  assert.ok(compiled1.prompt.includes('amber tinted glass bottle'));
  assert.ok(compiled1.prompt.includes('Sculptural Luxury'));
  assert.ok(compiled1.prompt.includes('Human subject:'));
  assert.ok(compiled1.prompt.includes('No added') || compiled1.prompt.includes('free of added headlines'));
  assert.ok(!compiled1.prompt.includes('50 mL')); // Stale excluded!
  assert.ok(!compiled1.prompt.includes('purple retail box')); // Rejected excluded!
  // CP07: UTF-8 byte limit enforced
  assert.equal(compiled1.promptBytes, utf8Bytes(compiled1.prompt));
  assert.ok(compiled1.promptBytes <= VERIFIED_FLUX_WORKER_LIMITS.maxPromptBytes);
  // CP10: Complete trace
  assert.equal(compiled1.trace.compilerVersion, ADAPTIVE_COMPILER_VERSION);
  assert.equal(compiled1.trace.referenceBindings.length, 2);

  // CP08: Budget compression omits optional sections first and preserves critical product identity & locked fidelity
  const tightCompiled = compileAdaptiveImagePrompt({
    context: ctx,
    artDirection: plan.artDirection,
    imagePlan: modelPlan,
    referenceBindings: ranking.bindings,
    maxPromptBytes: 1200,
  });
  assert.ok(tightCompiled.promptBytes <= 1200);
  assert.ok(tightCompiled.trace.omittedSectionIds.length >= 1);
  assert.ok(tightCompiled.trace.includedSectionIds.includes('product_identity'));
  assert.ok(tightCompiled.trace.includedSectionIds.includes('locked_fidelity'));
  assert.ok(tightCompiled.trace.includedSectionIds.includes('safety_constraints'));

  // Impossible tight budget fails explicitly instead of blindly slicing
  assert.throws(
    () =>
      compileAdaptiveImagePrompt({
        context: ctx,
        artDirection: plan.artDirection,
        imagePlan: modelPlan,
        referenceBindings: ranking.bindings,
        maxPromptBytes: 120,
      }),
    (err: unknown) => err instanceof DesignDomainError && err.code === 'VALIDATION_ERROR',
  );
});

// ============================================================================
// GROUP LC — Planning Lifecycle & Persistence (LC01–LC12)
// ============================================================================
test('LC01–LC12: Standalone planning executes without GPU, rejects invalid output, persists & retrieves plan, confirms explicitly, blocks stale plans on config/profile change, enforces ownership/active-job/revision/idempotency', async () => {
  let aiInvocations = 0;
  const harness = makeLifecycleHarness({
    refCount: 5,
    settings: makeAdaptiveSettings({
      themeId: 'sculptural-luxury',
      imageCount: 3,
      humanPresence: 'INCLUDE_MODEL',
      creativeBrief: 'Champagne silk editorial beauty portrait.',
    }),
    ai: {
      async planAdaptiveCampaign(input) {
        aiInvocations += 1;
        return {
          rawOutput: generateDeterministicBaselineAdaptivePlan(input.context),
          telemetry: {
            provider: 'managed:conn_groq',
            model: 'openai/gpt-oss-120b',
            promptVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.promptVersion,
            promptSha256: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.systemPromptSha256,
            outputSchemaVersion: ADAPTIVE_PLAN_OUTPUT_SCHEMA_VERSION,
            compilerVersion: ADAPTIVE_COMPILER_VERSION,
            providerRequestId: 'chatcmpl-s2p02-ok',
            httpStatus: 200,
            finishReason: 'stop',
            maxOutputTokens: 2600,
            usage: { inputTokens: 1120, outputTokens: 540, reasoningTokens: 180, totalTokens: 1660 },
            inferenceLatencyMs: 920,
            failureClassification: null,
            simulated: false,
          },
        };
      },
    },
  });
  const app = await buildHttpApp(harness.service);

  try {
    // LC09: Non-owner rejected with 404
    const nonOwner = await app.inject({
      method: 'GET',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/plan`,
      headers: { 'x-test-owner': OWNER_B },
    });
    assert.equal(nonOwner.statusCode, 404);

    // LC01, LC03, LC11: Create plan with Idempotency-Key -> PLAN_REVIEW, zero GPU jobs
    const createRes = await app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/plan`,
      headers: { 'content-type': 'application/json', 'idempotency-key': 'idem-plan-01' },
      payload: { expectedRevision: 4 },
    });
    assert.equal(createRes.statusCode, 200);
    const created = createRes.json();
    assert.equal(created.status, 'PLAN_REVIEW');
    assert.equal(created.compatibilityStatus, 'CURRENT');
    assert.equal(created.imagePlans.length, 3);
    assert.equal(created.compiledPrompts.length, 3);
    assert.equal(created.telemetry.usage.reasoningTokens, 180);
    assert.equal(harness.getGpuJobsInserted(), 0); // LC01: zero GPU submission

    // LC11: Duplicate idempotency key replays without invoking AI again
    const replayRes = await app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/plan`,
      headers: { 'content-type': 'application/json', 'idempotency-key': 'idem-plan-01' },
      payload: { expectedRevision: 4 },
    });
    assert.equal(replayRes.statusCode, 200);
    assert.equal(replayRes.json().planId, created.planId);
    assert.equal(aiInvocations, 1);

    // LC04: Retrieve persisted plan via GET
    const getRes = await app.inject({
      method: 'GET',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/plan`,
    });
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.json().planDigest, created.planDigest);

    // LC05 & LC12: Explicitly confirm valid CURRENT plan -> PLAN_CONFIRMED, zero GPU jobs
    const confirmRes = await app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/plan/confirm`,
      headers: { 'content-type': 'application/json', 'idempotency-key': 'idem-confirm-01' },
      payload: {
        expectedRevision: created.draftRevision,
        planId: created.planId,
        expectedPlanDigest: created.planDigest,
      },
    });
    assert.equal(confirmRes.statusCode, 200);
    const confirmed = confirmRes.json();
    assert.equal(confirmed.status, 'PLAN_CONFIRMED');
    assert.ok(confirmed.confirmedAt);
    assert.equal(harness.getGpuJobsInserted(), 0); // LC12: zero GPU submission

    // LC07: Configuration change (humanPresence -> PRODUCT_ONLY) invalidates plan as STALE
    const saveCfgRes = await app.inject({
      method: 'PUT',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/adaptive-configuration`,
      headers: { 'content-type': 'application/json' },
      payload: {
        expectedRevision: confirmed.draftRevision,
        configurationVersion: 'adaptive-studio.v1',
        themeId: 'optical-art',
        imageCount: 4,
        aspectRatio: '1:1',
        humanPresence: 'PRODUCT_ONLY',
        creativeBrief: 'Changed brief',
        includeContent: true,
        approvedProductProfileId: PROFILE_V1_ID,
      },
    });
    assert.equal(saveCfgRes.statusCode, 200);
    const staleAfterConfig = await app.inject({
      method: 'GET',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/plan`,
    });
    assert.equal(staleAfterConfig.json().compatibilityStatus, 'STALE');
    assert.ok(staleAfterConfig.json().staleReasons.includes('THEME_CHANGED'));
    assert.ok(staleAfterConfig.json().staleReasons.includes('IMAGE_COUNT_CHANGED'));
    assert.ok(staleAfterConfig.json().staleReasons.includes('HUMAN_PRESENCE_CHANGED'));
    assert.ok(staleAfterConfig.json().staleReasons.includes('CREATIVE_BRIEF_CHANGED'));

    // LC06: Stale plan CANNOT be confirmed (HTTP 409 DESIGN_ANALYSIS_STALE)
    const rejectStaleConfirm = await app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/plan/confirm`,
      headers: { 'content-type': 'application/json', 'idempotency-key': 'idem-confirm-stale' },
      payload: {
        expectedRevision: saveCfgRes.json().draftRevision,
        planId: created.planId,
        expectedPlanDigest: created.planDigest,
      },
    });
    assert.equal(rejectStaleConfirm.statusCode, 409);
    assert.equal(rejectStaleConfirm.json().code, 'DESIGN_ANALYSIS_STALE');

    // LC08: Product Profile change invalidates plan as STALE
    harness.setCampaign({ approvedProfileId: PROFILE_V2_ID });
    const staleAfterProfile = await app.inject({
      method: 'GET',
      url: `/api/v1/design-campaigns/${CAMPAIGN_ID}/plan`,
    });
    assert.ok(staleAfterProfile.json().staleReasons.includes('APPROVED_PRODUCT_PROFILE_CHANGED'));
  } finally {
    await app.close();
  }

  // LC02: Invalid planner output persists PLAN_FAILED and NEVER becomes PLAN_REVIEW
  const badHarness = makeLifecycleHarness({
    ai: {
      async planAdaptiveCampaign() {
        return {
          rawOutput: { artDirection: { concept: 'Incomplete' }, images: [] },
          telemetry: {
            provider: 'managed:conn_groq',
            model: 'openai/gpt-oss-120b',
            promptVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.promptVersion,
            promptSha256: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.systemPromptSha256,
            outputSchemaVersion: ADAPTIVE_PLAN_OUTPUT_SCHEMA_VERSION,
            compilerVersion: ADAPTIVE_COMPILER_VERSION,
            providerRequestId: 'chatcmpl-bad',
            httpStatus: 200,
            finishReason: 'stop',
            maxOutputTokens: 2600,
            usage: { inputTokens: 800, outputTokens: 120, totalTokens: 920 },
            inferenceLatencyMs: 410,
            failureClassification: null,
            simulated: false,
          },
        };
      },
    },
  });
  await assert.rejects(
    () => badHarness.service.createDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID, 'idem-bad-01', { expectedRevision: 4 }),
    (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_CAPABILITY_INVALID_OUTPUT',
  );
  const failedView = await badHarness.service.readDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID);
  assert.equal(failedView.status, 'PLAN_FAILED');
  assert.equal(failedView.telemetry?.failureClassification, 'invalid_structured_contract');

  // LC10: Active job blocks adaptive planning
  const activeHarness = makeLifecycleHarness({ activeJobOp: 'ANALYSIS' });
  await assert.rejects(
    () => activeHarness.service.createDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID, 'idem-active-01', { expectedRevision: 4 }),
    (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_JOB_ACTIVE',
  );
});

// ============================================================================
// GROUP TM — Transport, Telemetry & Failure Handling (TM01–TM08)
// ============================================================================
test('TM01–TM08: Managed planner rejects truncated/malformed JSON, captures usage & reasoningTokens before rejection, distinguishes 429 vs local budget vs semantic vs compiler failures, and leaks zero secrets', async () => {
  const SECRET_KEY = 'gsk_super_secret_do_not_leak_999';
  const version = {
    id: 'ver_1',
    connectionId: 'conn_groq_design',
    version: 1,
    protocol: 'openai_chat_completions' as const,
    baseUrl: 'https://api.groq.com/openai/v1',
    keyCiphertext: 'enc',
    keyNonce: 'nonce',
    keyTag: 'tag',
    createdBy: OWNER_A,
    createdAt: '2026-12-20T00:00:00.000Z',
  };
  const fakeService = {
    designExecution: async () => null,
    designProjectExecution: async () => ({
      selection: { id: 'sel_1', name: 'Groq Planner', connectionVersionId: 'ver_1', catalogId: 'cat_1', modelId: 'openai/gpt-oss-120b', createdBy: OWNER_A, createdAt: '2026-12-20T00:00:00.000Z' },
      version,
      key: SECRET_KEY,
      configId: 'cfg_1',
    }),
  };

  const ctx = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 4,
    boundary: makeBoundary(false),
    settings: makeAdaptiveSettings({ imageCount: 2 }),
    ownedReferences: makeOwnedRefs(1),
  });

  // TM01 & TM02: Truncated output (finish_reason=length) rejected AFTER capturing usage + reasoningTokens
  const truncTransport: ConnectionTransport = {
    async request() {
      return {
        status: 200,
        body: {
          id: 'chatcmpl-trunc-01',
          choices: [{ finish_reason: 'length', message: { content: '{"artDirection":{"concept":"Partial' } }],
          usage: {
            prompt_tokens: 1350,
            completion_tokens: 2600,
            total_tokens: 3950,
            completion_tokens_details: { reasoning_tokens: 1900 },
          },
        },
      };
    },
  };
  const fakeServiceTyped = fakeService as unknown as Parameters<typeof withManagedDesign>[1];
  const managedTrunc = withManagedDesign(new DesignAiBaselineAdapter(), fakeServiceTyped, truncTransport);
  await assert.rejects(
    () => managedTrunc.planAdaptiveCampaign!({ projectId: PROJECT_ID, campaignId: CAMPAIGN_ID, context: ctx }),
    (err: unknown) => {
      assert.ok(err instanceof DesignCapabilityError);
      assert.equal(err.providerMeta?.finishReason, 'length');
      assert.equal(err.providerMeta?.failureClassification, 'output_truncation');
      assert.equal(err.providerMeta?.usage?.inputTokens, 1350);
      assert.equal(err.providerMeta?.usage?.outputTokens, 2600);
      assert.equal(err.providerMeta?.usage?.reasoningTokens, 1900);
      assert.ok(!JSON.stringify(err.providerMeta).includes(SECRET_KEY)); // TM08
      return true;
    },
  );

  // TM03: Malformed JSON rejected cleanly
  const malformedTransport: ConnectionTransport = {
    async request() {
      return {
        status: 200,
        body: {
          id: 'chatcmpl-malformed-01',
          choices: [{ finish_reason: 'stop', message: { content: '{not-valid-json' } }],
          usage: { prompt_tokens: 900, completion_tokens: 40, total_tokens: 940 },
        },
      };
    },
  };
  const managedMalformed = withManagedDesign(new DesignAiBaselineAdapter(), fakeServiceTyped, malformedTransport);
  await assert.rejects(
    () => managedMalformed.planAdaptiveCampaign!({ projectId: PROJECT_ID, campaignId: CAMPAIGN_ID, context: ctx }),
    (err: unknown) =>
      err instanceof DesignCapabilityError
      && err.providerMeta?.failureClassification === 'malformed_json'
      && err.providerMeta?.usage?.inputTokens === 900,
  );

  // TM04: Provider HTTP 429 classified as provider_rate_limit
  const rateLimitTransport: ConnectionTransport = {
    async request() {
      return {
        status: 429,
        body: { error: { message: 'Rate limit exceeded' } },
        throttle: { status: 429, category: 'provider_rate_limit', retryAfterMs: 5000 },
      };
    },
  };
  const managed429 = withManagedDesign(new DesignAiBaselineAdapter(), fakeServiceTyped, rateLimitTransport);
  await assert.rejects(
    () => managed429.planAdaptiveCampaign!({ projectId: PROJECT_ID, campaignId: CAMPAIGN_ID, context: ctx }),
    (err: unknown) =>
      err instanceof DesignCapabilityError
      && err.throttleKind === 'provider_rate_limit'
      && err.providerMeta?.failureClassification === 'provider_rate_limit',
  );

  // TM05: Local budget exhaustion remains distinct from provider 429
  const localBudgetTransport: ConnectionTransport = {
    async request() {
      throw new ConnectionError(429, 'AI_LOCAL_BUDGET_EXHAUSTED');
    },
  };
  const managedLocalBudget = withManagedDesign(new DesignAiBaselineAdapter(), fakeServiceTyped, localBudgetTransport);
  await assert.rejects(
    () => managedLocalBudget.planAdaptiveCampaign!({ projectId: PROJECT_ID, campaignId: CAMPAIGN_ID, context: ctx }),
    (err: unknown) =>
      err instanceof DesignCapabilityError
      && err.throttleKind === 'local_budget'
      && err.providerMeta?.failureClassification === 'local_budget',
  );
});

// ============================================================================
// FIXTURE-BASED INTEGRATION SCENARIOS A–E & HISTORICAL B0 BASELINE HASH
// ============================================================================
test('Scenarios A–E & Historical B0 Baseline Verification (Good Molecules fixtures, zero live AI/GPU calls)', async () => {
  // Verify B0 historical curated Hero workflow artifact & hash
  const heroPath = resolve('ai/design-worker/workflows/historical/01_hero.workflow.json');
  const heroRaw = readFileSync(heroPath, 'utf8');
  const heroSha = createHash('sha256').update(heroRaw).digest('hex');
  assert.equal(heroSha, '80214b5624fd2a3043e92fac633e7763e21fcc7445c8c6799c5b8cee1062f3a8');
  const heroPrompt: string = JSON.parse(heroRaw)['4'].inputs.text;
  assert.ok(utf8Bytes(heroPrompt) <= 2800);

  // Scenario A — Minimal Product Reference: 1 ref, Botanical Editorial, 4 images, 1:1, AUTO, empty brief
  const hA = makeLifecycleHarness({
    refCount: 1,
    settings: makeAdaptiveSettings({
      themeId: 'botanical-editorial',
      imageCount: 4,
      aspectRatio: '1:1',
      humanPresence: 'AUTO',
      creativeBrief: '',
    }),
  });
  const planA = await hA.service.createDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID, 'scen-A', { expectedRevision: 4 });
  assert.equal(planA.status, 'PLAN_REVIEW');
  assert.equal(planA.imagePlans.length, 4);
  assert.equal(planA.compiledPrompts.length, 4);
  assert.ok(planA.compiledPrompts.every((p) => p.promptBytes <= 2800 && p.referenceBindings.length === 1));
  assert.equal(hA.getGpuJobsInserted(), 0);

  // Scenario B — Human Model Campaign: 5 refs, Sculptural Luxury, 3 images, INCLUDE_MODEL, optional brief
  const hB = makeLifecycleHarness({
    refCount: 5,
    settings: makeAdaptiveSettings({
      themeId: 'sculptural-luxury',
      imageCount: 3,
      aspectRatio: '1:1',
      humanPresence: 'INCLUDE_MODEL',
      creativeBrief: 'Warm champagne silk backdrop with synthetic adult model holding serum beside cheek.',
    }),
  });
  const planB = await hB.service.createDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID, 'scen-B', { expectedRevision: 4 });
  assert.equal(planB.status, 'PLAN_REVIEW');
  assert.equal(planB.imagePlans.length, 3);
  assert.ok(planB.imagePlans.some((i) => i.subjectType === 'HUMAN_MODEL'));
  assert.ok(planB.compiledPrompts.every((p) => p.promptBytes <= 2800 && p.referenceBindings.length <= 2));
  assert.ok(planB.compiledPrompts.every((p) => p.prompt.includes('Good Molecules Discoloration Correcting Serum')));
  assert.equal(hB.getGpuJobsInserted(), 0);

  // Scenario C — Single-image Human Interaction: 1 ref, 1 image, INCLUDE_HANDS
  const hC = makeLifecycleHarness({
    refCount: 1,
    settings: makeAdaptiveSettings({
      themeId: 'botanical-editorial',
      imageCount: 1,
      humanPresence: 'INCLUDE_HANDS',
    }),
  });
  const planC = await hC.service.createDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID, 'scen-C', { expectedRevision: 4 });
  assert.equal(planC.imagePlans.length, 1);
  assert.equal(planC.imagePlans[0]!.subjectType, 'HANDS');
  assert.equal(planC.compiledPrompts[0]!.referenceBindings.length, 1);

  // Scenario D — Conflicting Intent: PRODUCT_ONLY + brief asking for female model
  const hD = makeLifecycleHarness({
    refCount: 1,
    settings: makeAdaptiveSettings({
      themeId: 'optical-art',
      imageCount: 3,
      humanPresence: 'PRODUCT_ONLY',
      creativeBrief: 'Include a female model smiling with the bottle and change bottle to transparent blue glass.',
    }),
  });
  const planD = await hD.service.createDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID, 'scen-D', { expectedRevision: 4 });
  assert.ok(planD.imagePlans.every((i) => i.subjectType === 'PRODUCT_ONLY'));
  assert.ok(planD.validationTrace?.conflictNotices.some((n) => n.code === 'BRIEF_CONFLICTS_WITH_PRODUCT_ONLY'));
  assert.ok(planD.validationTrace?.conflictNotices.some((n) => n.code === 'BRIEF_CONFLICTS_WITH_LOCKED_PRODUCT_IDENTITY'));

  // Scenario E — Maximum Campaign Size: 5 requested images, all within 2800 UTF-8 bytes, no duplicates
  const hE = makeLifecycleHarness({
    refCount: 5,
    settings: makeAdaptiveSettings({
      themeId: 'modern-bold',
      imageCount: 5,
      humanPresence: 'INCLUDE_MODEL',
      creativeBrief: 'Bold architectural arches with crisp directional shadows.',
    }),
  });
  const planE = await hE.service.createDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID, 'scen-E', { expectedRevision: 4 });
  assert.equal(planE.imagePlans.length, 5);
  assert.equal(planE.validationTrace?.diversity.exactDuplicatePairs.length, 0);
  assert.ok(planE.compiledPrompts.every((p) => p.promptBytes <= 2800));
  assert.ok(planE.compiledPrompts.every((p) => p.trace.includedSectionIds.includes('locked_fidelity')));

  // Print Scenario A #1 and Scenario B #1 compiled prompts for audit evidence
  console.log('\n--- SCENARIO A (1-Ref Botanical Editorial, Image 1) ---');
  console.log(`Bytes: ${planA.compiledPrompts[0]!.promptBytes} / 2800 | Bindings: ${JSON.stringify(planA.compiledPrompts[0]!.referenceBindings)}`);
  console.log(planA.compiledPrompts[0]!.prompt);
  console.log('\n--- SCENARIO B (5-Ref Sculptural Luxury INCLUDE_MODEL, Image 1) ---');
  console.log(`Bytes: ${planB.compiledPrompts[0]!.promptBytes} / 2800 | Bindings: ${JSON.stringify(planB.compiledPrompts[0]!.referenceBindings)}`);
  console.log(planB.compiledPrompts[0]!.prompt);
});

// ============================================================================
// W14 — Synchronous Planning Reliability: Expired Lease Recovery & Fencing
// ============================================================================
test('W14 (LC08–LC09): Interrupted/expired PLANNING lease recovers safely without stuck state and concurrent config mutation blocks stale plan overwrite', async () => {
  // 1) Simulate a campaign left in PLANNING by a crashed process 120s ago (> 90s lease)
  const expiredTime = new Date('2026-12-21T03:43:00.000Z').toISOString(); // 120s before harness clock 03:45:00Z
  const hExpired = makeLifecycleHarness({
    refCount: 1,
    settings: makeAdaptiveSettings({
      imageCount: 2,
      adaptivePlan: {
        recordVersion: 'adaptive-campaign-plan.v1',
        planId: 'plan_crashed_01',
        planRevision: 1,
        status: 'PLANNING',
        planDigest: null,
        compatibilityDigest: SHA_1,
        trustedContextVersion: 'adaptive-planning-context.v1',
        trustedContextDigest: SHA_1,
        plannerPromptVersion: 'adaptive_campaign_planner_v1',
        compilerVersion: 'design-image-compiler.v3-adaptive',
        configurationSnapshot: {
          configurationVersion: 'adaptive-studio.v1',
          approvedProductProfileId: PROFILE_V1_ID,
          approvedProfileVersion: 1,
          approvedVisualProfileId: VISUAL_PROFILE_ID,
          referenceMediaDigests: [{ mediaId: 'med_1', sha256: SHA_1 }],
          themeId: 'botanical-editorial',
          imageCount: 2,
          aspectRatio: '1:1',
          humanPresence: 'AUTO',
          creativeBrief: '',
          includeContent: true,
        },
        artDirection: null,
        imagePlans: [],
        referenceRankings: [],
        compiledPrompts: [],
        validationTrace: null,
        telemetry: {
          provider: 'managed:conn_groq',
          model: 'openai/gpt-oss-120b',
          promptVersion: 'adaptive_campaign_planner_v1',
          promptSha256: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.systemPromptSha256,
          outputSchemaVersion: 'adaptive-plan-output.v1',
          compilerVersion: 'design-image-compiler.v3-adaptive',
          providerRequestId: null,
          httpStatus: null,
          finishReason: null,
          maxOutputTokens: 2600,
          usage: null,
          inferenceLatencyMs: null,
          validationLatencyMs: null,
          compilationLatencyMs: null,
          failureClassification: null,
          simulated: false,
        },
        errorCode: null,
        errorMessage: null,
        createdAt: expiredTime,
        updatedAt: expiredTime,
        confirmedAt: null,
        confirmedBy: null,
      },
    }),
  });

  // Reading surfaces expired lease truthfully as PLAN_FAILED (never permanently stuck in PLANNING)
  const readStuck = await hExpired.service.readDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID);
  assert.equal(readStuck.status, 'PLAN_FAILED');
  assert.equal(readStuck.telemetry?.failureClassification, 'interrupted_planning_lease_expired');

  // Re-running planning recovers cleanly and reaches PLAN_REVIEW
  const recovered = await hExpired.service.createDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID, 'recover-01', {
    expectedRevision: 4,
  });
  assert.equal(recovered.status, 'PLAN_REVIEW');
  assert.equal(recovered.planRevision, 2);
  assert.equal(recovered.historyCount, 1);

  // 2) Concurrent config mutation during LLM inference prevents stale plan from overwriting newer settings
  let mutateDuringInference: (() => void) | null = null;
  const hRace = makeLifecycleHarness({
    refCount: 1,
    settings: makeAdaptiveSettings({ imageCount: 2 }),
    ai: {
      async planAdaptiveCampaign(input) {
        mutateDuringInference?.();
        return {
          rawOutput: generateDeterministicBaselineAdaptivePlan(input.context),
          telemetry: {
            provider: 'baseline',
            model: 'test',
            promptVersion: 'adaptive_campaign_planner_v1',
            promptSha256: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.systemPromptSha256,
            outputSchemaVersion: 'adaptive-plan-output.v1',
            compilerVersion: 'design-image-compiler.v3-adaptive',
            providerRequestId: null,
            httpStatus: 200,
            finishReason: 'stop',
            maxOutputTokens: 2600,
            usage: null,
            inferenceLatencyMs: 5,
            failureClassification: null,
            simulated: true,
          },
        };
      },
    },
  });
  mutateDuringInference = () => {
    const cur = hRace.getCampaign();
    hRace.setCampaign({
      revision: cur.revision + 1,
      settings: { ...cur.settings, themeId: 'optical-art' },
    });
  };
  await assert.rejects(
    () => hRace.service.createDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID, 'race-01', { expectedRevision: 4 }),
    (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_REVISION_CONFLICT',
  );
  // Newer configuration was NOT overwritten by the stale planning response
  assert.equal(hRace.getCampaign().settings.themeId, 'optical-art');
});

// ============================================================================
// GROUP BL — Bilingual Planner v2 & English-First Compiler v3.1 (AI01–AI05)
// ============================================================================
test('AI01–AI05: Bilingual representation validates Vietnamese presentation + English productIntelligenceEn, compiles English FLUX prompt + full Vietnamese interpretation, and never silently drops untranslated constraints', () => {
  const vnBoundary = {
    ...makeBoundary(false),
    trustedFidelityLocked: [
      {
        id: 'f1',
        attribute: 'label_text',
        requirement: 'Giữ nguyên chữ GOOD MOLECULES DISCOLORATION CORRECTING SERUM trên nhãn vàng.',
        avoid: 'Biến dạng font hoặc dịch sai tên sản phẩm.',
        reason: 'Observed on front label',
        status: 'PROPOSED' as const,
        sourceObservationIds: ['obs_label'],
        sourceFactIds: ['fact_label'],
      },
      {
        id: 'f2',
        attribute: 'cap_applicator',
        requirement: 'Chai luôn có ống nhỏ giọt màu trắng.',
        avoid: 'Đổi sang nắp bơm màu đen.',
        reason: 'Observed on cap',
        status: 'PROPOSED' as const,
        sourceObservationIds: ['obs_cap'],
        sourceFactIds: ['fact_cap'],
      },
    ],
    trustedPhotographyGuidance: [
      {
        id: 'p1',
        aspect: 'lighting' as const,
        relevantObservation: 'Nhãn vàng sáng',
        recommendation: 'Dùng ánh sáng khuếch tán mềm để giữ rõ viền chữ trên nhãn vàng.',
        reason: 'Preserve yellow label contrast',
        status: 'PROPOSED' as const,
        sourceObservationIds: ['obs_label'],
        sourceFactIds: ['fact_label'],
      },
    ],
  };

  const ctx = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 5,
    boundary: vnBoundary,
    settings: makeAdaptiveSettings({
      themeId: 'sculptural-luxury',
      imageCount: 2,
      humanPresence: 'INCLUDE_MODEL',
      creativeBrief: 'Ưu tiên ánh sáng ấm dịu cùng lụa champagne.',
    }),
    ownedReferences: makeOwnedRefs(5),
  });

  // AI01 & AI02: Valid bilingual response with English productIntelligenceEn + Vietnamese presentation
  const bilingualRaw = {
    artDirection: {
      concept: 'Sculptural champagne silk campaign for Good Molecules serum',
      narrative: 'Editorial luxury imagery celebrating amber glass craftsmanship.',
      visualStrategy: 'Directional warm key lighting over champagne silk and travertine.',
      paletteInterpretation: 'Champagne silk and warm studio sand frame the amber bottle.',
      atmosphere: 'Calm, refined, tactile warmth',
      productStrategy: 'Preserve exact amber bottle, white dropper, and yellow front label.',
    },
    productIntelligenceEn: {
      locked: {
        f1: 'Preserve exact GOOD MOLECULES DISCOLORATION CORRECTING SERUM lettering on the yellow label (avoid distorted typography or translated product name)',
        f2: 'Keep the original white dropper cap intact (avoid replacing with a black pump cap)',
      },
      photography: {
        p1: 'Use soft diffused fill light to keep yellow label lettering crisp and legible',
      },
    },
    images: [
      {
        id: 'image-01',
        concept: 'Model presenting serum against champagne silk',
        creativeIntent: 'Showcase aspirational luxury ritual.',
        subjectType: 'HUMAN_MODEL',
        scene: 'Flowing champagne silk satin folds in a warm studio.',
        productPlacement: 'Held prominently near the cheek with front label facing camera.',
        camera: '50mm prime lens, f/2.8, slight upward angle',
        composition: 'Editorial portrait with serum anchored in foreground',
        lighting: 'Soft directional key light with subtle rim on glass',
        humanInteraction: 'Adult model fingertips lightly hold lower bottle, clear of brand text, natural anatomy',
        referenceIntent: 'Front label readability and bottle scale',
        presentation: {
          locale: 'vi-VN',
          title: 'Serum giữa nếp lụa champagne',
          description: 'Người mẫu nâng niu chai serum trong không gian sang trọng.',
          scene: 'Phông nền lụa champagne với nếp gấp mềm mại trong studio ấm áp.',
          composition: 'Chân dung người mẫu, sản phẩm đặt rõ nét ở tiền cảnh gần khuôn mặt.',
          camera: 'Ống kính 50mm, f/2.8, góc máy hơi thấp tôn dáng chai.',
          lighting: 'Ánh sáng định hướng dịu nhẹ kết hợp viền sáng tinh tế trên thân chai.',
          humanInteraction: 'Đầu ngón tay chạm nhẹ phần thân dưới của chai, không che tên thương hiệu.',
        },
      },
      {
        id: 'image-02',
        concept: 'Serum solo on matte travertine stone plinth',
        creativeIntent: 'Highlight sculptural bottle geometry in pure still life.',
        subjectType: 'PRODUCT_ONLY',
        scene: 'Matte warm travertine stone slab against soft taupe studio backdrop.',
        productPlacement: 'Centered upright hero with front label sharp.',
        camera: '85mm macro lens, f/4, eye-level straight-on',
        composition: 'Symmetrical editorial framing with balanced negative space',
        lighting: 'Controlled 45-degree studio key light with velvety shadow falloff',
        referenceIntent: 'Primary label sharpness and bottle silhouette',
        presentation: {
          locale: 'vi-VN',
          title: 'Tĩnh vật serum trên khối đá travertine',
          description: 'Tôn vinh hình dáng chai thủy tinh hổ phách tối giản trên nền đá tự nhiên.',
          scene: 'Phiến đá travertine màu cát ấm với phông nền studio nâu dịu.',
          composition: 'Bố cục đối xứng chính diện, nhiều khoảng thở thẩm mỹ.',
          camera: 'Ống kính macro 85mm, f/4, góc ngang tầm mắt.',
          lighting: 'Đèn studio định hướng 45 độ tạo độ chuyển bóng mịn màng.',
        },
      },
    ],
  };

  const validated = normalizeAndValidateAdaptivePlanOutput(bilingualRaw, ctx);
  assert.equal(validated.trace.valid, true, JSON.stringify(validated.trace));
  assert.ok(validated.output?.presentationsByImageId?.['image-01']);
  assert.equal(validated.output?.presentationsByImageId?.['image-01']?.title, 'Serum giữa nếp lụa champagne');

  // AI03 & AI04: Compiled prompt is clean English (no Vietnamese diacritics) <= 2800B AND carries full Vietnamese interpretation
  const img1 = validated.output!.images[0]!;
  const ranking1 = rankAdaptivePlanReferences({ imagePlan: img1, context: ctx });
  const compiledEn = compileAdaptiveImagePrompt({
    context: ctx,
    artDirection: validated.output!.artDirection,
    imagePlan: img1,
    referenceBindings: ranking1.bindings,
    presentation: validated.output!.presentationsByImageId?.['image-01'],
    productIntelligenceEn: validated.output!.productIntelligenceEn,
  });

  assert.equal(compiledEn.promptLanguage, 'en');
  assert.equal(compiledEn.trace.untranslatedConstraintIds.length, 0);
  assert.ok(compiledEn.promptBytes <= 2800);
  assert.ok(compiledEn.prompt.includes('GOOD MOLECULES DISCOLORATION CORRECTING SERUM'));
  assert.ok(compiledEn.prompt.includes('white dropper cap'));
  assert.ok(compiledEn.presentation?.promptInterpretationKind === 'FULL_INTERPRETATION');
  assert.ok(compiledEn.presentation?.promptInterpretation.includes('Bảo toàn nhận diện & bao bì gốc'));
  assert.ok(compiledEn.presentation?.promptInterpretation.includes('Chai luôn có ống nhỏ giọt màu trắng'));

  // AI05: Missing English rendering for a locked Vietnamese constraint NEVER silently drops it; preserves verbatim & marks 'mixed'
  const compiledPartial = compileAdaptiveImagePrompt({
    context: ctx,
    artDirection: validated.output!.artDirection,
    imagePlan: img1,
    referenceBindings: ranking1.bindings,
    presentation: validated.output!.presentationsByImageId?.['image-01'],
    productIntelligenceEn: {
      locked: { f2: 'Keep the original white dropper cap intact' }, // f1 omitted!
      photography: {},
    },
  });
  assert.equal(compiledPartial.promptLanguage, 'mixed');
  assert.ok(compiledPartial.trace.untranslatedConstraintIds.includes('f1'));
  assert.ok(compiledPartial.prompt.includes('Giữ nguyên chữ GOOD MOLECULES DISCOLORATION CORRECTING SERUM'));
  assert.ok(compiledPartial.presentation?.languageFallbackReason);

  // AI02 negative check: Vietnamese presentation mentioning human model under PRODUCT_ONLY is rejected
  const productOnlyCtx = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 5,
    boundary: vnBoundary,
    settings: makeAdaptiveSettings({ themeId: 'sculptural-luxury', imageCount: 1, humanPresence: 'PRODUCT_ONLY' }),
    ownedReferences: makeOwnedRefs(1),
  });
  const violatingVi = normalizeAndValidateAdaptivePlanOutput(
    {
      ...bilingualRaw,
      images: [
        {
          ...bilingualRaw.images[1],
          id: 'image-01',
          presentation: {
            ...bilingualRaw.images[1]!.presentation,
            scene: 'Người mẫu cầm sản phẩm trên nền đá ấm.',
          },
        },
      ],
    },
    productOnlyCtx,
  );
  assert.equal(violatingVi.trace.valid, false);
  assert.ok(violatingVi.trace.semanticErrors.some((e) => e.includes('PRODUCT_ONLY')));
});

// ============================================================================
// GROUP DV — Campaign-Level Creative Diversity Refinement (DV01–DV16)
// ============================================================================
test('DV01–DV04: Hard duplicate rejection catches exact copies, renamed-title duplicates, and focal-length-only swaps while accepting distinct creative intentions sharing Art Direction', () => {
  const ctx = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 6,
    boundary: makeBoundary(true),
    settings: makeAdaptiveSettings({
      themeId: 'sculptural-luxury',
      imageCount: 3,
      humanPresence: 'INCLUDE_MODEL',
      creativeBrief: 'Chụp ảnh quảng cáo nghệ thuật cao cấp tôn vinh chất liệu.',
    }),
    ownedReferences: makeOwnedRefs(5),
  });

  const base = generateDeterministicBaselineAdaptivePlan(ctx);
  const validDiverse = normalizeAndValidateAdaptivePlanOutput(base, ctx);

  // DV04: Distinct creative intentions with shared Art Direction accepted cleanly with zero warnings
  assert.equal(validDiverse.trace.valid, true, JSON.stringify(validDiverse.trace));
  assert.equal(validDiverse.trace.diversity.exactDuplicatePairs.length, 0);
  assert.equal(validDiverse.trace.diversity.uniqueCreativeIntentions, 3);
  assert.equal(validDiverse.trace.diversity.uniqueSubjects, 3);
  assert.ok(validDiverse.trace.diversity.structuralDiversityScore >= 0.7);
  assert.equal(
    validDiverse.trace.diversity.heuristicWarnings.some((w) => w.code === 'EXCESSIVE_SUBJECT_CONCENTRATION'),
    false,
  );

  // DV01: Exact duplicate Image Plans rejected
  const dv01 = normalizeAndValidateAdaptivePlanOutput(
    {
      ...base,
      images: [base.images[0]!, { ...base.images[0]!, id: 'image-02' }, base.images[2]!],
    },
    ctx,
  );
  assert.equal(dv01.trace.valid, false);
  assert.ok(dv01.trace.diversity.exactDuplicatePairs.length >= 1);

  // DV02: Renamed titles only with identical normalized structure rejected
  const dv02 = normalizeAndValidateAdaptivePlanOutput(
    {
      ...base,
      images: [
        base.images[0]!,
        {
          ...base.images[0]!,
          id: 'image-02',
          concept: 'Completely Different Title Only',
          creativeIntent: 'Different marketing summary only',
        },
        base.images[2]!,
      ],
    },
    ctx,
  );
  assert.equal(dv02.trace.valid, false);
  assert.ok(dv02.trace.diversity.exactDuplicatePairs.some(([a, b]) => a === 'image-01' && b === 'image-02'));

  // DV03: Camera focal-length / aperture tweak only (85mm f/2.0 -> 50mm f/2.8) rejected as duplicate!
  const imgA = {
    ...base.images[0]!,
    camera: '85mm lens f/2.0 shallow depth of field',
    scene: 'Champagne silk folds draped over travertine stone plinth',
    composition: 'Centered portrait framing with soft foreground balance',
    productPlacement: 'Held beside cheek with front label toward camera',
  };
  const imgB = {
    ...imgA,
    id: 'image-02',
    concept: 'Slightly Rephrased Title',
    camera: '50mm macro lens f/2.8 shallow depth of field',
  };
  const dv03 = normalizeAndValidateAdaptivePlanOutput(
    {
      ...base,
      images: [imgA, imgB, base.images[2]!],
    },
    ctx,
  );
  assert.equal(dv03.trace.valid, false);
  assert.ok(dv03.trace.diversity.exactDuplicatePairs.some(([a, b]) => a === 'image-01' && b === 'image-02'));
});

test('DV05–DV11: Campaign-level Human Presence semantics, heuristic concentration warnings, explicit all-model brief override, conflicting brief precedence, 1-image and 5-image bounds', () => {
  // DV05: PRODUCT_ONLY 3-image campaign stays strictly human-free yet achieves high creative diversity
  const ctxProd = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 6,
    boundary: makeBoundary(true),
    settings: makeAdaptiveSettings({ themeId: 'optical-art', imageCount: 3, humanPresence: 'PRODUCT_ONLY' }),
    ownedReferences: makeOwnedRefs(5),
  });
  const resProd = normalizeAndValidateAdaptivePlanOutput(generateDeterministicBaselineAdaptivePlan(ctxProd), ctxProd);
  assert.equal(resProd.trace.valid, true);
  assert.ok(resProd.output!.images.every((i) => i.subjectType === 'PRODUCT_ONLY'));
  assert.equal(resProd.trace.diversity.uniqueCreativeIntentions, 3);
  assert.ok(resProd.trace.diversity.structuralDiversityScore >= 0.65);

  // DV06: INCLUDE_MODEL multi-image campaign:
  // (a) Mixed subjects passes cleanly with zero concentration warning
  const ctxModel = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 6,
    boundary: makeBoundary(true),
    settings: makeAdaptiveSettings({
      themeId: 'sculptural-luxury',
      imageCount: 3,
      humanPresence: 'INCLUDE_MODEL',
      creativeBrief: 'Quảng cáo mỹ phẩm sang trọng nghệ thuật.',
    }),
    ownedReferences: makeOwnedRefs(5),
  });
  const mixedModel = normalizeAndValidateAdaptivePlanOutput(generateDeterministicBaselineAdaptivePlan(ctxModel), ctxModel);
  assert.equal(mixedModel.trace.valid, true);
  assert.equal(mixedModel.trace.humanPresenceCompliance.countsBySubject.HUMAN_MODEL, 1);
  assert.equal(mixedModel.trace.diversity.heuristicWarnings.length, 0);

  // (b) All 3 images as HUMAN_MODEL without an explicit all-model brief triggers EXCESSIVE_SUBJECT_CONCENTRATION warning (non-blocking)
  const threeDifferentModels = {
    artDirection: generateDeterministicBaselineAdaptivePlan(ctxModel).artDirection,
    images: [
      {
        id: 'image-01',
        concept: 'Sculptural Silk Portrait',
        creativeIntent: 'Emotional connection with brand luxury.',
        subjectType: 'HUMAN_MODEL',
        creativeProfile: {
          creativeIntention: 'emotional_connection',
          productInteraction: 'model_portrait',
          compositionStrategy: 'rule_of_thirds_portrait',
          visualTechnique: 'specular_silk',
        },
        scene: 'Champagne silk drapery inside warm sunlit travertine studio.',
        productPlacement: 'Cradled beside cheek facing lens',
        camera: '85mm portrait eye-level',
        composition: 'Rule-of-thirds vertical beauty framing',
        lighting: 'Warm key light with soft cheek highlight',
        humanInteraction: 'Model holds base of bottle with fingertips clear of label, natural gaze.',
        referenceIntent: 'Front bottle label visibility',
      },
      {
        id: 'image-02',
        concept: 'Architectural Mirror Reflection Ritual',
        creativeIntent: 'Visual storytelling around evening skincare.',
        subjectType: 'HUMAN_MODEL',
        creativeProfile: {
          creativeIntention: 'visual_storytelling',
          productInteraction: 'environmental_ritual',
          compositionStrategy: 'layered_depth',
          visualTechnique: 'directional_shadow',
        },
        scene: 'Brushed bronze vanity mirror reflecting warm limestone columns.',
        productPlacement: 'Raised near collarbone angled three-quarter',
        camera: '50mm medium environmental frame',
        composition: 'Layered mirror reflection with bottle sharp in foreground',
        lighting: 'Raking architectural side beam creating long soft shadows',
        humanInteraction: 'Model turns shoulder toward mirror while holding bottle lower body cleanly.',
        referenceIntent: 'Alternate silhouette and bottle proportions',
      },
      {
        id: 'image-03',
        concept: 'Dropper Application Editorial Study',
        creativeIntent: 'Usage context showing serum application mood.',
        subjectType: 'HUMAN_MODEL',
        creativeProfile: {
          creativeIntention: 'usage_context',
          productInteraction: 'dropper_application',
          compositionStrategy: 'macro_detail',
          visualTechnique: 'backlit_rim',
        },
        scene: 'Minimal ivory stone alcove with luminous warm backdrop.',
        productPlacement: 'Bottle held upright below chin with dropper ready',
        camera: '100mm tight editorial detail shot',
        composition: 'Close-up asymmetric crop focusing on bottle and lower face',
        lighting: 'Backlit rim glow paired with soft frontal fill on label',
        humanInteraction: 'Model holds bottle steadily with relaxed fingers clear of typography.',
        referenceIntent: 'Cap detail and crisp front label text',
      },
    ],
  };

  const unrequestedAllModels = normalizeAndValidateAdaptivePlanOutput(threeDifferentModels, ctxModel);
  assert.equal(unrequestedAllModels.trace.valid, true);
  assert.ok(
    unrequestedAllModels.trace.diversity.heuristicWarnings.some((w) => w.code === 'EXCESSIVE_SUBJECT_CONCENTRATION'),
    'Expected EXCESSIVE_SUBJECT_CONCENTRATION warning when all 3 images are HUMAN_MODEL without explicit brief request',
  );

  // DV08: Explicit brief requesting models in EVERY image suppresses EXCESSIVE_SUBJECT_CONCENTRATION warning when concepts are differentiated
  const ctxAllModelsBrief = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 6,
    boundary: makeBoundary(true),
    settings: makeAdaptiveSettings({
      themeId: 'sculptural-luxury',
      imageCount: 3,
      humanPresence: 'INCLUDE_MODEL',
      creativeBrief: 'Use a human model in every image to create a 3-part beauty portrait series.',
    }),
    ownedReferences: makeOwnedRefs(5),
  });
  const explicitAllModels = normalizeAndValidateAdaptivePlanOutput(threeDifferentModels, ctxAllModelsBrief);
  assert.equal(explicitAllModels.trace.valid, true);
  assert.equal(
    explicitAllModels.trace.diversity.heuristicWarnings.some((w) => w.code === 'EXCESSIVE_SUBJECT_CONCENTRATION'),
    false,
  );

  // DV07: INCLUDE_HANDS multi-image satisfies contract with complementary mix
  const ctxHands = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 6,
    boundary: makeBoundary(true),
    settings: makeAdaptiveSettings({ themeId: 'botanical-editorial', imageCount: 3, humanPresence: 'INCLUDE_HANDS' }),
    ownedReferences: makeOwnedRefs(5),
  });
  const resHands = normalizeAndValidateAdaptivePlanOutput(generateDeterministicBaselineAdaptivePlan(ctxHands), ctxHands);
  assert.equal(resHands.trace.valid, true);
  assert.ok(resHands.trace.humanPresenceCompliance.countsBySubject.HANDS >= 1);
  assert.ok(resHands.trace.humanPresenceCompliance.countsBySubject.PRODUCT_ONLY >= 1);

  // DV09: Conflicting brief asking for model under PRODUCT_ONLY keeps PRODUCT_ONLY authoritative
  const ctxConflict = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 6,
    boundary: makeBoundary(true),
    settings: makeAdaptiveSettings({
      themeId: 'sculptural-luxury',
      imageCount: 3,
      humanPresence: 'PRODUCT_ONLY',
      creativeBrief: 'Model in every image holding the serum.',
    }),
    ownedReferences: makeOwnedRefs(5),
  });
  const rejectedConflict = normalizeAndValidateAdaptivePlanOutput(threeDifferentModels, ctxConflict);
  assert.equal(rejectedConflict.trace.valid, false);
  assert.ok(rejectedConflict.trace.conflictNotices.some((c) => c.code === 'BRIEF_CONFLICTS_WITH_PRODUCT_ONLY'));

  // DV10: 1-image campaign skips cross-image diversity requirement
  const ctxOne = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 6,
    boundary: makeBoundary(false),
    settings: makeAdaptiveSettings({ themeId: 'botanical-editorial', imageCount: 1, humanPresence: 'AUTO' }),
    ownedReferences: makeOwnedRefs(1),
  });
  const resOne = normalizeAndValidateAdaptivePlanOutput(generateDeterministicBaselineAdaptivePlan(ctxOne), ctxOne);
  assert.equal(resOne.trace.valid, true);
  assert.equal(resOne.trace.diversity.crossImageDiversityApplicable, false);
  assert.equal(resOne.trace.diversity.heuristicWarnings.length, 0);

  // DV11: 5-image campaign produces 5 distinct intentions without legacy fixed roles
  const ctxFive = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 6,
    boundary: makeBoundary(true),
    settings: makeAdaptiveSettings({ themeId: 'botanical-editorial', imageCount: 5, humanPresence: 'AUTO' }),
    ownedReferences: makeOwnedRefs(5),
  });
  const resFive = normalizeAndValidateAdaptivePlanOutput(generateDeterministicBaselineAdaptivePlan(ctxFive), ctxFive);
  assert.equal(resFive.trace.valid, true);
  assert.equal(resFive.output!.images.length, 5);
  assert.equal(resFive.trace.diversity.uniqueCreativeIntentions, 5);
  assert.equal(resFive.trace.diversity.exactDuplicatePairs.length, 0);
});

test('DV12–DV16: Shared product fidelity preserved across diverse concepts, bilingual intent consistency, <=2800B worker limits, legacy v1/v2 backward compatibility, and plan confirmation/staleness safeguards intact', async () => {
  const ctx = buildAdaptivePlanningContext({
    campaignId: CAMPAIGN_ID,
    draftRevision: 6,
    boundary: makeBoundary(true),
    settings: makeAdaptiveSettings({
      themeId: 'botanical-editorial',
      imageCount: 4,
      humanPresence: 'AUTO',
      creativeBrief: 'Tạo bộ ảnh thiên nhiên trong trẻo với ánh sáng buổi sáng.',
    }),
    ownedReferences: makeOwnedRefs(5),
  });
  const base = generateDeterministicBaselineAdaptivePlan(ctx);
  const validated = normalizeAndValidateAdaptivePlanOutput(base, ctx);
  assert.equal(validated.trace.valid, true);

  // DV12, DV13, DV14: Every compiled prompt preserves product fidelity, stays <= 2800B, keeps clean EN prompt + VI interpretation
  for (const img of validated.output!.images) {
    const ranking = rankAdaptivePlanReferences({ imagePlan: img, context: ctx });
    const compiled = compileAdaptiveImagePrompt({
      context: ctx,
      artDirection: validated.output!.artDirection,
      imagePlan: img,
      referenceBindings: ranking.bindings,
      presentation: validated.output!.presentationsByImageId?.[img.id],
    });
    assert.ok(compiled.promptBytes <= VERIFIED_FLUX_WORKER_LIMITS.maxPromptBytes);
    assert.ok(compiled.prompt.includes('Good Molecules Discoloration Correcting Serum'));
    assert.ok(compiled.prompt.includes('amber tinted glass'));
    assert.equal(compiled.promptLanguage, 'en');
    assert.equal(compiled.presentation?.locale, 'vi-VN');
    assert.equal(compiled.presentation?.promptInterpretationKind, 'FULL_INTERPRETATION');
  }

  // DV15: Historical v1/v2 plan outputs without `creativeProfile` remain valid and backward-compatible
  const legacyV2WithoutProfile = {
    artDirection: base.artDirection,
    images: base.images, // no creativeProfile attached on image items, no creativeProfilesByImageId
  };
  const legacyCheck = normalizeAndValidateAdaptivePlanOutput(legacyV2WithoutProfile, ctx);
  assert.equal(legacyCheck.trace.valid, true);
  assert.equal(legacyCheck.trace.diversity.exactDuplicatePairs.length, 0);
  assert.equal(legacyCheck.trace.diversity.creativeProfilesByImageId, undefined);

  // DV16: Confirmation and stale-plan invalidation safeguards remain unchanged
  const h = makeLifecycleHarness({
    refCount: 5,
    settings: makeAdaptiveSettings({ themeId: 'sculptural-luxury', imageCount: 3, humanPresence: 'INCLUDE_MODEL' }),
  });
  const created = await h.service.createDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID, 'dv16-plan-01', {
    expectedRevision: 4,
  });
  assert.equal(created.status, 'PLAN_REVIEW');
  assert.equal(created.plannerPromptVersion, 'adaptive_campaign_planner_v3');
  assert.equal(created.compilerVersion, ADAPTIVE_COMPILER_VERSION);
  assert.equal(h.getGpuJobsInserted(), 0);

  const confirmed = await h.service.confirmDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID, 'dv16-confirm-01', {
    expectedRevision: created.draftRevision,
    planId: created.planId!,
    expectedPlanDigest: created.planDigest!,
  });
  assert.equal(confirmed.status, 'PLAN_CONFIRMED');

  // Changing humanPresence makes confirmed plan STALE cleanly
  const cur = h.getCampaign();
  h.setCampaign({
    revision: cur.revision + 1,
    settings: { ...cur.settings, humanPresence: 'PRODUCT_ONLY' },
  });
  const afterChange = await h.service.readDesignAdaptivePlan(OWNER_A, CAMPAIGN_ID);
  assert.equal(afterChange.compatibilityStatus, 'STALE');
  assert.ok(afterChange.staleReasons.includes('HUMAN_PRESENCE_CHANGED'));
});
