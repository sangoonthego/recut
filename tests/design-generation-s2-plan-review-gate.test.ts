import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ADAPTIVE_PLAN_RECORD_VERSION,
  DesignDomainError,
  buildAdaptiveExecutionSnapshot,
  buildAdaptiveImageSpecFromSnapshot,
  buildAdaptivePlanningContext,
  buildTrustedProductIntelligenceBoundary,
  compileAdaptiveImagePrompt,
  computeAdaptivePlanCompatibilityDigest,
  evaluateAdaptivePlanCompatibility,
  generateDeterministicBaselineAdaptivePlan,
  rankAdaptivePlanReferences,
  sha256Hex,
  type AdaptiveExecutionOwnedReference,
  type AdaptiveExecutionPinnedReference,
  type AdaptiveWorkerCapabilityLimits,
  type DesignApprovedProfile,
  type DesignSettings,
  type PersistedAdaptiveCampaignPlanRecord,
} from '../server/src/modules/design-generation/index';

const NOW = '2026-12-30T20:00:00.000Z';
const REF_SHA = 'e'.repeat(64);

const WORKER_PROFILE: AdaptiveWorkerCapabilityLimits = {
  id: 'flux3-klein-base-bf16-lora-v3-s4',
  workflowDigest: 'a'.repeat(64),
  modelDigest: 'b'.repeat(64),
  runtimeRevision: 'rev-s4',
  maxReferences: 2,
  maxConcurrency: 1,
  maxPromptBytes: 2800,
  maxReferenceBytes: 5_000_000,
  maxTotalReferenceBytes: 10_000_000,
  maxOutputBytes: 10_000_000,
  sizes: [{ width: 1024, height: 1024 }],
};

function makeContextAndPlan(status: 'PLAN_REVIEW' | 'PLAN_CONFIRMED') {
  const approvedProfile: DesignApprovedProfile = {
    id: 'prof_1',
    projectId: 'proj_1',
    productId: 'prod_1',
    version: 1,
    status: 'approved',
    confirmedAt: NOW,
    provenance: {
      provider: 'managed:conn_groq',
      modelVersion: 'qwen/qwen3.8-27b',
      promptVersion: 'product_intelligence_v2_1',
      configurationVersion: 'cfg_1:ver_1',
      inputDigest: REF_SHA,
      simulated: false,
      createdAt: NOW,
    },
    facts: {
      name: 'IMAGE MD Restoring Power-C Serum',
      brand: 'IMAGE Skincare',
      category: 'Skincare',
      productType: 'Serum',
      summary: 'Vitamin C facial serum in amber dropper bottle.',
      benefits: ['Brightens dull skin'],
      ingredients: ['Tetrahexyldecyl Ascorbate'],
      claims: [],
      usps: [],
      useCases: [],
      evidence: [],
      missingFields: [],
    },
  };

  const boundary = buildTrustedProductIntelligenceBoundary({
    approvedProfile,
    visualProfileId: 'vp_1',
    confirmedAt: NOW,
    approvedFacts: [],
    analysisFacts: [],
    decisions: [],
    intelligence: null,
    referenceMetadata: [
      {
        mediaId: 'med_1',
        sha256: REF_SHA,
        roles: ['FRONT'],
        identityMatch: 'MATCH',
        quality: 'USABLE',
        evidence: [{ mediaId: 'med_1', observation: 'Clear front amber serum bottle' }],
      },
    ],
  });

  const settings: DesignSettings = {
    configurationVersion: 'adaptive-studio.v1',
    themeId: 'sculptural-luxury',
    imageCount: 3,
    aspectRatio: '1:1',
    humanPresence: 'AUTO',
    creativeBrief: 'Warm champagne studio mood',
    approvedProductProfileId: 'prof_1',
    configuredAt: NOW,
    requestedRoles: ['hero'],
    includeContent: true,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
  };

  const context = buildAdaptivePlanningContext({
    campaignId: 'camp_review_1',
    draftRevision: 4,
    boundary,
    settings,
    ownedReferences: [
      {
        mediaId: 'med_1',
        sha256: REF_SHA,
        width: 1024,
        height: 1024,
        sizeBytes: 2048,
        mimeType: 'image/png',
        isPrimary: true,
        originalFilename: 'image-md-front.png',
      },
    ],
  });

  const baseline = generateDeterministicBaselineAdaptivePlan(context);
  const compiledPrompts = baseline.images.map((img) => {
    const ranking = rankAdaptivePlanReferences({ imagePlan: img, context });
    return compileAdaptiveImagePrompt({
      context,
      artDirection: baseline.artDirection,
      imagePlan: img,
      referenceBindings: ranking.bindings,
    });
  });

  const configSnapshot = {
    configurationVersion: 'adaptive-studio.v1' as const,
    approvedProductProfileId: 'prof_1',
    approvedProfileVersion: 1,
    approvedVisualProfileId: 'vp_1',
    referenceMediaDigests: [{ mediaId: 'med_1', sha256: REF_SHA }],
    themeId: 'sculptural-luxury' as const,
    imageCount: 3 as const,
    aspectRatio: '1:1' as const,
    humanPresence: 'AUTO' as const,
    creativeBrief: 'Warm champagne studio mood',
    includeContent: true,
  };

  const compatDigest = computeAdaptivePlanCompatibilityDigest(configSnapshot);

  const plan: PersistedAdaptiveCampaignPlanRecord = {
    recordVersion: ADAPTIVE_PLAN_RECORD_VERSION,
    planId: 'plan_review_1',
    planRevision: 1,
    status,
    planDigest: 'd'.repeat(64),
    trustedContextVersion: 'adaptive-planning-context.v1',
    trustedContextDigest: context.contextDigest,
    compatibilityDigest: compatDigest,
    plannerPromptVersion: 'adaptive_campaign_planner_v3',
    compilerVersion: 'design-image-compiler.v3.1-bilingual',
    configurationSnapshot: configSnapshot,
    rawProviderOutput: null,
    artDirection: baseline.artDirection,
    imagePlans: baseline.images,
    referenceRankings: [],
    compiledPrompts,
    validationTrace: null,
    telemetry: {
      provider: 'deterministic',
      model: 'baseline',
      promptVersion: 'adaptive_campaign_planner_v3',
      promptSha256: 'c'.repeat(64),
      outputSchemaVersion: 'adaptive-plan-output.v3',
      compilerVersion: 'design-image-compiler.v3.1-bilingual',
      providerRequestId: null,
      httpStatus: null,
      finishReason: 'stop',
      maxOutputTokens: 2048,
      usage: null,
      inferenceLatencyMs: 1,
      validationLatencyMs: 1,
      compilationLatencyMs: 1,
      failureClassification: null,
      simulated: true,
    },
    errorCode: null,
    errorMessage: null,
    createdAt: NOW,
    updatedAt: NOW,
    confirmedAt: status === 'PLAN_CONFIRMED' ? NOW : null,
    confirmedBy: status === 'PLAN_CONFIRMED' ? 'user_1' : null,
  };

  return { plan, settings };
}

describe('RECUT-DG-S2-PLAN-REVIEW-GATE-01 — Backend Approval Gate & Prompt Digest Integrity', () => {
  it('PRG-BE01: blocks execution snapshot admission when plan is still in PLAN_REVIEW (unapproved)', () => {
    const { plan } = makeContextAndPlan('PLAN_REVIEW');
    const ownedRefs = new Map<string, AdaptiveExecutionOwnedReference>([
      ['med_1', { mediaId: 'med_1', sha256: REF_SHA, sizeBytes: 1024 }],
    ]);
    const slotIds = new Map<number, string>([
      [1, 'slot_1'],
      [2, 'slot_2'],
      [3, 'slot_3'],
    ]);

    assert.throws(
      () =>
        buildAdaptiveExecutionSnapshot({
          campaignId: 'camp_review_1',
          generationId: 'gen_review_1',
          plan,
          ownedReferencesById: ownedRefs,
          slotIdsByOrdinal: slotIds,
          workerProfile: WORKER_PROFILE,
          workerSimulated: true,
          admittedAt: NOW,
        }),
      (err: unknown) =>
        err instanceof DesignDomainError && err.code === 'DESIGN_CONFIRMATION_INCOMPLETE',
    );
  });

  it('PRG-BE02: preserves exact reviewed compiled prompts & SHA-256 digests byte-for-byte into worker ImageGenerationSpec without recompiling', () => {
    const { plan } = makeContextAndPlan('PLAN_CONFIRMED');
    const ownedRefs = new Map<string, AdaptiveExecutionOwnedReference>([
      ['med_1', { mediaId: 'med_1', sha256: REF_SHA, sizeBytes: 1024 }],
    ]);
    const slotIds = new Map<number, string>([
      [1, 'slot_1'],
      [2, 'slot_2'],
      [3, 'slot_3'],
    ]);

    const { snapshot } = buildAdaptiveExecutionSnapshot({
      campaignId: 'camp_review_1',
      generationId: 'gen_review_1',
      plan,
      ownedReferencesById: ownedRefs,
      slotIdsByOrdinal: slotIds,
      workerProfile: WORKER_PROFILE,
      workerSimulated: true,
      admittedAt: NOW,
    });

    assert.equal(snapshot.images.length, 3);
    const pinnedRefs = new Map<string, AdaptiveExecutionPinnedReference>([
      [
        'med_1',
        {
          mediaId: 'med_1',
          assetId: 'deriv_1',
          sourceSha256: REF_SHA,
          derivativeSha256: 'f'.repeat(64),
          mimeType: 'image/png',
          sizeBytes: 1024,
          storageKey: 'design/med_1.png',
        },
      ],
    ]);

    for (let i = 0; i < plan.compiledPrompts.length; i += 1) {
      const reviewed = plan.compiledPrompts[i]!;
      const imgSnap = snapshot.images[i]!;
      const { spec } = buildAdaptiveImageSpecFromSnapshot({
        generationId: 'gen_review_1',
        snapshot,
        imageSnap: imgSnap,
        slot: {
          id: imgSnap.slotId,
          requestedRole: imgSnap.storageSlotRole,
          effectiveRole: imgSnap.storageSlotRole,
        },
        pinnedRefsByMediaId: pinnedRefs,
        workerProfile: WORKER_PROFILE,
        seed: imgSnap.generationSettings.seed,
        inferenceDefaults: { steps: 28, sampler: 'euler', scheduler: 'simple', guidance: 4 },
      });

      assert.equal(spec.prompt.text, reviewed.prompt);
      assert.equal(spec.prompt.textDigest, reviewed.textDigest);
      assert.equal(sha256Hex(spec.prompt.text), reviewed.textDigest);
    }
  });

  it('PRG-BE03: invalidates compatibility to STALE whenever creative theme, image count, brief, profile, or references change', () => {
    const { plan, settings } = makeContextAndPlan('PLAN_REVIEW');

    const current = evaluateAdaptivePlanCompatibility(plan, {
      approvedProfileId: 'prof_1',
      approvedVisualProfileId: 'vp_1',
      ownedReferences: [{ mediaId: 'med_1', sha256: REF_SHA }],
      settings,
    });
    assert.equal(current.status, 'CURRENT');

    const themeStale = evaluateAdaptivePlanCompatibility(plan, {
      approvedProfileId: 'prof_1',
      approvedVisualProfileId: 'vp_1',
      ownedReferences: [{ mediaId: 'med_1', sha256: REF_SHA }],
      settings: { ...settings, themeId: 'optical-art' },
    });
    assert.equal(themeStale.status, 'STALE');

    const countStale = evaluateAdaptivePlanCompatibility(plan, {
      approvedProfileId: 'prof_1',
      approvedVisualProfileId: 'vp_1',
      ownedReferences: [{ mediaId: 'med_1', sha256: REF_SHA }],
      settings: { ...settings, imageCount: 4 },
    });
    assert.equal(countStale.status, 'STALE');

    const profileStale = evaluateAdaptivePlanCompatibility(plan, {
      approvedProfileId: 'prof_2',
      approvedVisualProfileId: 'vp_2',
      ownedReferences: [{ mediaId: 'med_1', sha256: REF_SHA }],
      settings,
    });
    assert.equal(profileStale.status, 'STALE');

    const refStale = evaluateAdaptivePlanCompatibility(plan, {
      approvedProfileId: 'prof_1',
      approvedVisualProfileId: 'vp_1',
      ownedReferences: [{ mediaId: 'med_2', sha256: '9'.repeat(64) }],
      settings,
    });
    assert.equal(refStale.status, 'STALE');
  });

  it('PRG-BE04: compiles complete digest-bound Vietnamese prompt presentation without mutating canonical English prompt or SHA-256 digest', () => {
    const approvedProfile: DesignApprovedProfile = {
      id: 'prof_bi_1',
      projectId: 'proj_1',
      productId: 'prod_1',
      version: 1,
      status: 'approved',
      confirmedAt: NOW,
      provenance: {
        provider: 'managed:conn_groq',
        modelVersion: 'qwen/qwen3.8-27b',
        promptVersion: 'product_intelligence_v2_1',
        configurationVersion: 'cfg_1:ver_1',
        inputDigest: REF_SHA,
        simulated: false,
        createdAt: NOW,
      },
      facts: {
        name: 'IMAGE MD Restoring Power-C Serum',
        brand: 'IMAGE Skincare',
        category: 'Skincare',
        productType: 'Serum',
        summary: 'Vitamin C facial serum in amber glass dropper bottle.',
        benefits: ['Hỗ trợ làm sáng da'],
        ingredients: ['Tetrahexyldecyl Ascorbate'],
        claims: [],
        usps: [],
        useCases: [],
        evidence: [],
        missingFields: [],
      },
    };

    const boundary = buildTrustedProductIntelligenceBoundary({
      approvedProfile,
      visualProfileId: 'vp_1',
      confirmedAt: NOW,
      approvedFacts: [],
      analysisFacts: [],
      decisions: [],
      intelligence: null,
      referenceMetadata: [
        {
          mediaId: 'med_1',
          sha256: REF_SHA,
          roles: ['FRONT'],
          identityMatch: 'MATCH',
          quality: 'USABLE',
          evidence: [{ mediaId: 'med_1', observation: 'Clear front amber serum bottle' }],
        },
      ],
    });

    const settings: DesignSettings = {
      configurationVersion: 'adaptive-studio.v1',
      themeId: 'sculptural-luxury',
      imageCount: 1,
      aspectRatio: '1:1',
      humanPresence: 'PRODUCT_ONLY',
      creativeBrief: '',
      approvedProductProfileId: 'prof_bi_1',
      configuredAt: NOW,
      requestedRoles: ['hero'],
      includeContent: false,
      locale: 'vi-VN',
      platform: 'instagram',
      objective: 'awareness',
    };

    const context = buildAdaptivePlanningContext({
      campaignId: 'camp_bi_1',
      draftRevision: 2,
      boundary,
      settings,
      ownedReferences: [
        {
          mediaId: 'med_1',
          sha256: REF_SHA,
          width: 1024,
          height: 1024,
          sizeBytes: 2048,
          mimeType: 'image/png',
          isPrimary: true,
          originalFilename: 'image-md-front.png',
        },
      ],
    });

    const baseline = generateDeterministicBaselineAdaptivePlan(context);
    const imgPlan = baseline.images[0]!;
    const ranking = rankAdaptivePlanReferences({ imagePlan: imgPlan, context });

    // Compile WITHOUT presentation vs WITH presentation: canonical English prompt & digest MUST be 100% byte-identical!
    const englishOnly = compileAdaptiveImagePrompt({
      context,
      artDirection: baseline.artDirection,
      imagePlan: imgPlan,
      referenceBindings: ranking.bindings,
    });
    const bilingual = compileAdaptiveImagePrompt({
      context,
      artDirection: baseline.artDirection,
      imagePlan: imgPlan,
      referenceBindings: ranking.bindings,
      presentation: {
        locale: 'vi-VN',
        title: 'Ảnh chủ đạo sang trọng cho IMAGE MD Serum',
        description: 'Chai serum đặt trang trọng trên lụa champagne và đá travertine.',
        scene: 'Chai serum đứng thẳng trên nền vải lụa satin champagne và tường đá travertine.',
        composition: 'Khung hình chủ thể bề thế với khoảng thở tinh tế.',
        camera: 'Góc chụp ngang tầm mắt nghiêng ba phần tư.',
        lighting: 'Đèn studio chính định hướng có kiểm soát.',
      },
    });

    assert.equal(bilingual.prompt, englishOnly.prompt);
    assert.equal(bilingual.textDigest, englishOnly.textDigest);
    assert.equal(bilingual.promptBytes, englishOnly.promptBytes);
    assert.equal(bilingual.presentation?.sourcePromptDigest, bilingual.textDigest);

    const viText = bilingual.presentation?.promptInterpretation ?? '';
    // Preserves brand & product name verbatim + every major section (identity, subject restriction, scene/placement/camera/composition/lighting, art direction, photography, materials, fidelity, safety + theme safety)
    assert.match(viText, /IMAGE Skincare IMAGE MD Restoring Power-C Serum/);
    assert.match(viText, /<ref_image_0>/);
    assert.match(viText, /Giới hạn chủ thể:/);
    assert.match(viText, /Bối cảnh \(Ảnh chủ đạo sang trọng cho IMAGE MD Serum\):/);
    assert.match(viText, /Vị trí đặt sản phẩm:/);
    assert.match(viText, /Góc máy:/);
    assert.match(viText, /Bố cục:/);
    assert.match(viText, /Ánh sáng:/);
    assert.match(viText, /Định hướng chiến dịch/);
    assert.match(viText, /Phong cách nhiếp ảnh:/);
    assert.match(viText, /Bảng màu & chất liệu bối cảnh:/);
    assert.match(viText, /Bảo toàn nhận diện & bao bì gốc:/);
    assert.match(viText, /Quy tắc an toàn & ràng buộc phủ định:/);
    assert.match(viText, /Đá cao cấp và chi tiết ánh kim chỉ dùng cho bối cảnh/);
  });
});
