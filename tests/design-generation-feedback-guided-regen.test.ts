import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import {
  DesignCampaignService,
  DesignDomainError,
  DesignJobOrchestrator,
  EVIDENCE_CONDITIONED_COMPILER_VERSION,
  FEEDBACK_CORRECTION_SPEC_VERSION,
  MockDesignAiCapabilities,
  MockDesignWorker,
  TARGETED_REGENERATION_PROVENANCE_VERSION,
  buildAdaptiveImageSpecFromSnapshot,
  buildTargetedRegenerationPlan,
  compileEvidenceConditionedPrompt,
  interpretUserFeedbackForRegeneration,
  previewFeedbackGuidedRegeneration,
  sha256Hex,
  type AdaptiveExecutionImageSnapshot,
  type AdaptiveExecutionSnapshot,
  type AdaptiveWorkerCapabilityLimits,
  type DesignGenerationStore,
  type DesignMediaPort,
  type DesignStoredAssetMeta,
  type DesignWorkerPort,
  type DesignWorkerRequest,
  type EvidenceAttributeInput,
  type StoredAssetVersionRecord,
  type StoredAttemptRecord,
  type StoredCampaignRecord,
  type StoredGenerationRecord,
  type StoredJobRecord,
  type StoredPinnedReferenceRecord,
  type StoredSlotRecord,
  type TargetedRegenerationPlan,
} from '../server/src/modules/design-generation/index';

const OWNER = 'owner-fgr-1';
const CAMPAIGN_ID = 'camp-fgr-1';
const GENERATION_ID = 'gen-fgr-1';
const SLOT_OPEN_ID = 'slot-open-dropper';
const SLOT_CLOSED_ID = 'slot-closed-hero';
const VER1_ID = 'ver-fgr-1';
const VER2_ID = 'ver-fgr-2';
const ASSET1_ID = 'asset-fgr-1';
const ASSET2_ID = 'asset-fgr-2';
const NOW = new Date('2026-12-30T19:00:00.000Z');

// Realistic IMAGE MD serum prompts mirroring the exact V3.1 compiler output format
const IMAGE_MD_OPEN_DROPPER_PROMPT = `Sculptural Luxury skincare advertising photograph featuring IMAGE MD restoring power-C serum. The exact IMAGE MD restoring power-C serum shown in <ref_image_0> is the hero product; use <ref_image_1> as supporting geometry and proportion reference.

Hand interaction: Hands gently hold the amber glass bottle and detached white dropper poised directly above the open neck to dispense serum. Keep front label unobstructed toward camera, realistic skin texture, natural product scale, and natural hand anatomy.

Scene (Hands dispensing serum in a ritualistic pose): Soft suede surface, hands poised over bottle from above. Placement: Open neck with dropper ready above bottle, label fully visible. Camera: 100mm macro f/2.5, 1/160s. Composition: Overhead view, geometric layout of hands and bottle. Lighting: Side directional light casting soft shadows.

Styling palette & materials: Champagne silk gold, studio sand, brushed champagne metal accents in background only.

Preserve exact product identity, original silhouette, cap, and label artwork: 30 mL / 1 fl oz.

Safety: Only the original product packaging contains printed lettering; keep all surrounding surfaces free of added headlines, slogans, extra logos, or watermarks.`;

const IMAGE_MD_CLOSED_HERO_PROMPT = `Sculptural Luxury skincare advertising photograph featuring IMAGE MD restoring power-C serum. The exact IMAGE MD restoring power-C serum shown in <ref_image_0> is the hero product; use <ref_image_1> as supporting geometry and proportion reference.

Subject restriction: product-only still life composition with zero people, models, faces, or visible hands.

Scene (Sculptural hero of the serum): Matte travertine slab with a flowing champagne-silk fold behind the closed bottle. Placement: Upright closed serum bottle centered, front label facing camera, label fully visible. Camera: 50mm lens, f/2.8, eye-level perspective. Lighting: Key light left, soft fill, rim highlight on silk.

Styling palette & materials: Warm gold and deep bronze stone backdrop paired with brushed champagne metal accents in background only.

Preserve the referenced bottle silhouette, cap, material finish, proportions, and original front label artwork without redesigning the packaging.

Safety: Only the original product packaging contains printed lettering; keep all surrounding surfaces free of added headlines, slogans, extra logos, or watermarks.`;

const IMAGE_MD_CELR_ATTRIBUTES: readonly EvidenceAttributeInput[] = [
  {
    id: 'obs-bottle-body',
    factId: 'fact-body-1',
    group: 'color_identity',
    attribute: 'bottle body color',
    value: 'dark amber glass cylindrical bottle body',
    status: 'OBSERVED',
    decision: 'CONFIRM',
    evidenceCount: 3,
  },
  {
    id: 'obs-dropper-cap',
    factId: 'fact-cap-1',
    group: 'packaging_anatomy',
    attribute: 'dropper assembly',
    value: 'matte white dropper bulb with ribbed white collar',
    status: 'OBSERVED',
    decision: 'CONFIRM',
    evidenceCount: 3,
  },
  {
    id: 'obs-front-label',
    factId: 'fact-label-1',
    group: 'label_anatomy',
    attribute: 'front label',
    value: 'white clinical label with black IMAGE MD typography',
    status: 'OBSERVED',
    decision: 'CONFIRM',
    evidenceCount: 3,
  },
];

function makeOpenImageSnap(): AdaptiveExecutionImageSnapshot {
  return {
    imagePlanId: 'image-03',
    slotId: SLOT_OPEN_ID,
    ordinal: 3,
    storageSlotRole: 'lifestyle',
    concept: 'Hands dispensing serum in a ritualistic pose',
    creativeIntent: 'Demonstrate dropper serum dispensing above the open bottle neck',
    subjectType: 'HANDS',
    presentation: {
      locale: 'vi-VN',
      title: 'Nghi thức nhỏ giọt tinh chất',
      description: 'Hai tay nhỏ giọt tinh chất trên nền lụa champagne.',
    },
    compiledPrompt: IMAGE_MD_OPEN_DROPPER_PROMPT,
    compiledPromptHash: sha256Hex(IMAGE_MD_OPEN_DROPPER_PROMPT),
    compiledPromptBytes: Buffer.byteLength(IMAGE_MD_OPEN_DROPPER_PROMPT, 'utf8'),
    referenceBindings: [
      { slot: 1, mediaId: 'med-1', sha256: '1'.repeat(64), role: 'FRONT', analyzed: true, rationale: 'Primary front product reference' },
      { slot: 2, mediaId: 'med-2', sha256: '2'.repeat(64), role: 'ALTERNATE', analyzed: true, rationale: 'Supporting angle reference' },
    ],
    generationSettings: {
      aspectRatio: '1:1',
      width: 1024,
      height: 1024,
      seed: 103,
    },
  };
}

function makeClosedImageSnap(): AdaptiveExecutionImageSnapshot {
  return {
    imagePlanId: 'image-01',
    slotId: SLOT_CLOSED_ID,
    ordinal: 1,
    storageSlotRole: 'hero',
    concept: 'Sculptural hero of the serum',
    creativeIntent: 'Centered upright closed serum bottle hero shot',
    subjectType: 'PRODUCT_ONLY',
    presentation: {
      locale: 'vi-VN',
      title: 'Ảnh hero chai serum',
      description: 'Chai serum đặt trên phiến đá travertine.',
    },
    compiledPrompt: IMAGE_MD_CLOSED_HERO_PROMPT,
    compiledPromptHash: sha256Hex(IMAGE_MD_CLOSED_HERO_PROMPT),
    compiledPromptBytes: Buffer.byteLength(IMAGE_MD_CLOSED_HERO_PROMPT, 'utf8'),
    referenceBindings: [
      { slot: 1, mediaId: 'med-1', sha256: '1'.repeat(64), role: 'FRONT', analyzed: true, rationale: 'Primary front product reference' },
      { slot: 2, mediaId: 'med-2', sha256: '2'.repeat(64), role: 'ALTERNATE', analyzed: true, rationale: 'Supporting angle reference' },
    ],
    generationSettings: {
      aspectRatio: '1:1',
      width: 1024,
      height: 1024,
      seed: 101,
    },
  };
}

const WORKER_PROFILE: AdaptiveWorkerCapabilityLimits = {
  id: 'flux-klein-lora-v3',
  workflowDigest: 'a'.repeat(64),
  modelDigest: 'b'.repeat(64),
  runtimeRevision: 'rev-1',
  maxReferences: 2,
  maxConcurrency: 1,
  maxPromptBytes: 2800,
  maxReferenceBytes: 5_000_000,
  maxTotalReferenceBytes: 10_000_000,
  maxOutputBytes: 10_000_000,
  sizes: [{ width: 1024, height: 1024 }],
};

describe('RECUT-DG-FEEDBACK-GUIDED-REGEN-01 — Structured Interpreter & Compiler', () => {
  it('FGR-01: interprets Vietnamese duplicate dropper feedback on open-bottle concept without forcing a closed bottle', () => {
    const issue = 'Ảnh hiện tại bị dư nắp serum (ống dropper).';
    const result = interpretUserFeedbackForRegeneration({
      userReportedIssue: issue,
      basePrompt: IMAGE_MD_OPEN_DROPPER_PROMPT,
      subjectType: 'HANDS',
      concept: 'Hands dispensing serum in a ritualistic pose',
      creativeIntent: 'Demonstrate dropper serum dispensing above open neck',
      evidenceAttributes: IMAGE_MD_CELR_ATTRIBUTES,
    });

    assert.equal(result.ok, true);
    assert.equal(result.correction.schemaVersion, FEEDBACK_CORRECTION_SPEC_VERSION);
    assert.equal(result.correction.category, 'EXTRA_OR_DUPLICATE_PART');
    assert.equal(result.correction.packagingStatePreserved, 'OPEN_DISPENSING');
    assert.match(result.correction.correctiveClauseEn, /strictly one serum bottle with exactly one dropper assembly in active open-bottle use/i);
    assert.match(result.correction.correctiveClauseEn, /no second cap/i);
    assert.doesNotMatch(result.correction.correctiveClauseEn, /keep the bottle closed/i);
    // Raw Vietnamese text must NEVER be concatenated into the English generation prompt
    assert.doesNotMatch(result.correction.correctiveClauseEn, /dư nắp|Ảnh hiện tại/i);

    const compiled = compileEvidenceConditionedPrompt({
      interventionMode: 'FEEDBACK_GUIDED_ONLY',
      basePrompt: IMAGE_MD_OPEN_DROPPER_PROMPT,
      imagePlanId: 'image-03',
      subjectType: 'HANDS',
      concept: 'Hands dispensing serum in a ritualistic pose',
      creativeIntent: 'Demonstrate dropper serum dispensing above open neck',
      approvedProfileVersion: 1,
      evidenceAttributes: IMAGE_MD_CELR_ATTRIBUTES,
      feedbackCorrection: result.correction,
    });

    assert.equal(compiled.ok, true);
    assert.equal(compiled.compilerVersion, EVIDENCE_CONDITIONED_COMPILER_VERSION);
    assert.deepEqual(compiled.appliedInterventions, ['FEEDBACK']);
    assert.notEqual(compiled.refinedPromptHash, compiled.originalPromptHash);
    assert.ok(compiled.promptBytes <= 2800);
    assert.match(compiled.refinedPrompt, /Single-assembly integrity:/);
    assert.doesNotMatch(compiled.refinedPrompt, /Ảnh hiện tại bị dư nắp/);
  });

  it('FGR-02: interprets English duplicate dropper feedback on closed-bottle hero concept and resolves conflicting detached-dropper clauses', () => {
    const promptWithContradiction = IMAGE_MD_CLOSED_HERO_PROMPT.replace(
      'Placement: Upright closed serum bottle centered',
      'Placement: Upright closed serum bottle centered with detached white dropper near open neck',
    );
    const result = interpretUserFeedbackForRegeneration({
      userReportedIssue: 'Extra duplicate serum dropper cap floating next to the bottle',
      basePrompt: IMAGE_MD_CLOSED_HERO_PROMPT,
      subjectType: 'PRODUCT_ONLY',
      concept: 'Sculptural hero of the serum',
      creativeIntent: 'Centered upright closed serum bottle hero shot',
      evidenceAttributes: IMAGE_MD_CELR_ATTRIBUTES,
    });

    assert.equal(result.ok, true);
    assert.equal(result.correction.category, 'EXTRA_OR_DUPLICATE_PART');
    assert.equal(result.correction.packagingStatePreserved, 'CLOSED_INTACT');
    assert.deepEqual(result.correction.conflictPatternsToResolve, ['DETACHED_DROPPER_CONFLICT']);

    const compiled = compileEvidenceConditionedPrompt({
      interventionMode: 'FEEDBACK_GUIDED_ONLY',
      basePrompt: promptWithContradiction,
      imagePlanId: 'image-01',
      subjectType: 'PRODUCT_ONLY',
      concept: 'Sculptural hero of the serum',
      creativeIntent: 'Centered upright closed serum bottle hero shot',
      approvedProfileVersion: 1,
      evidenceAttributes: IMAGE_MD_CELR_ATTRIBUTES,
      feedbackCorrection: result.correction,
    });

    assert.equal(compiled.ok, true);
    assert.doesNotMatch(compiled.refinedPrompt, /detached white dropper/i);
    assert.ok(compiled.deduplicatedClauses.length >= 1, 'conflicting clause must be resolved and logged');
  });

  it('FGR-03: interprets Vietnamese and English duplicate bottle feedback as WRONG_OBJECT_COUNT', () => {
    const vi = interpretUserFeedbackForRegeneration({
      userReportedIssue: 'Ảnh bị dư 2 chai serum trong khung hình',
      basePrompt: IMAGE_MD_CLOSED_HERO_PROMPT,
      subjectType: 'PRODUCT_ONLY',
      concept: 'Sculptural hero of the serum',
      creativeIntent: 'Hero shot',
    });
    const en = interpretUserFeedbackForRegeneration({
      userReportedIssue: 'Duplicate bottle appeared in the frame',
      basePrompt: IMAGE_MD_CLOSED_HERO_PROMPT,
      subjectType: 'PRODUCT_ONLY',
      concept: 'Sculptural hero of the serum',
      creativeIntent: 'Hero shot',
    });

    assert.equal(vi.ok, true);
    assert.equal(vi.correction.category, 'WRONG_OBJECT_COUNT');
    assert.match(vi.correction.correctiveClauseEn, /Strict object count:.*strictly one single product bottle/i);

    assert.equal(en.ok, true);
    assert.equal(en.correction.category, 'WRONG_OBJECT_COUNT');
  });

  it('FGR-04: interprets wrong product color grounded in confirmed CELR evidence and fails closed when evidence is missing', () => {
    const grounded = interpretUserFeedbackForRegeneration({
      userReportedIssue: 'Màu thân chai bị lệch và nắp bị nhiễm ánh kim',
      basePrompt: IMAGE_MD_CLOSED_HERO_PROMPT,
      subjectType: 'PRODUCT_ONLY',
      concept: 'Sculptural hero of the serum',
      creativeIntent: 'Hero shot',
      evidenceAttributes: IMAGE_MD_CELR_ATTRIBUTES,
    });
    assert.equal(grounded.ok, true);
    assert.equal(grounded.correction.category, 'COLOR_OR_MATERIAL_DRIFT');
    assert.match(grounded.correction.correctiveClauseEn, /dark amber glass cylindrical bottle body/i);
    assert.match(grounded.correction.correctiveClauseEn, /brushed champagne metal/i);
    assert.ok(grounded.correction.sourceObservationIds.includes('obs-bottle-body'));
    assert.ok(grounded.correction.sourceFactIds.includes('fact-body-1'));

    const missingEvidence = interpretUserFeedbackForRegeneration({
      userReportedIssue: 'Wrong bottle color in generated image',
      basePrompt: IMAGE_MD_CLOSED_HERO_PROMPT,
      subjectType: 'PRODUCT_ONLY',
      concept: 'Sculptural hero of the serum',
      creativeIntent: 'Hero shot',
      evidenceAttributes: [],
    });
    assert.equal(missingEvidence.ok, false);
    assert.equal(missingEvidence.code, 'INSUFFICIENT_EVIDENCE');
    assert.match(missingEvidence.messageVi, /hồ sơ sản phẩm/i);
  });

  it('FGR-05: rejects unsupported, vague, contradictory/locked-identity, concept-conflicting, and multi-intervention feedback', () => {
    const vague = interpretUserFeedbackForRegeneration({
      userReportedIssue: 'Làm đẹp hơn đi',
      basePrompt: IMAGE_MD_OPEN_DROPPER_PROMPT,
      subjectType: 'HANDS',
      concept: 'Hand ritual',
      creativeIntent: 'Dispensing',
    });
    assert.equal(vague.ok, false);
    assert.equal(vague.code, 'EMPTY_OR_TOO_VAGUE');

    const unsupported = interpretUserFeedbackForRegeneration({
      userReportedIssue: 'Thêm hiệu ứng tuyết rơi mùa đông vào hậu cảnh',
      basePrompt: IMAGE_MD_OPEN_DROPPER_PROMPT,
      subjectType: 'HANDS',
      concept: 'Hand ritual',
      creativeIntent: 'Dispensing',
    });
    assert.equal(unsupported.ok, false);
    assert.equal(unsupported.code, 'UNSUPPORTED_FEEDBACK');

    const lockedColorMutation = interpretUserFeedbackForRegeneration({
      userReportedIssue: 'Đổi màu chai sang màu xanh dương nổi bật hơn',
      basePrompt: IMAGE_MD_CLOSED_HERO_PROMPT,
      subjectType: 'PRODUCT_ONLY',
      concept: 'Hero shot',
      creativeIntent: 'Hero',
    });
    assert.equal(lockedColorMutation.ok, false);
    assert.equal(lockedColorMutation.code, 'CONFLICTS_WITH_LOCKED_IDENTITY');

    const promoTextInjection = interpretUserFeedbackForRegeneration({
      userReportedIssue: 'Chèn chữ giảm giá 50% lên góc ảnh',
      basePrompt: IMAGE_MD_CLOSED_HERO_PROMPT,
      subjectType: 'PRODUCT_ONLY',
      concept: 'Hero shot',
      creativeIntent: 'Hero',
    });
    assert.equal(promoTextInjection.ok, false);
    assert.equal(promoTextInjection.code, 'CONFLICTS_WITH_LOCKED_IDENTITY');

    const handFixOnProductOnly = interpretUserFeedbackForRegeneration({
      userReportedIssue: 'Ngón tay cầm chai bị méo',
      basePrompt: IMAGE_MD_CLOSED_HERO_PROMPT,
      subjectType: 'PRODUCT_ONLY',
      concept: 'Hero shot',
      creativeIntent: 'Hero',
    });
    assert.equal(handFixOnProductOnly.ok, false);
    assert.equal(handFixOnProductOnly.code, 'CONFLICTS_WITH_CONCEPT');

    const multiIntervention = interpretUserFeedbackForRegeneration({
      userReportedIssue: 'Ảnh bị dư nắp dropper và màu thân chai bị sai so với gốc',
      basePrompt: IMAGE_MD_OPEN_DROPPER_PROMPT,
      subjectType: 'HANDS',
      concept: 'Hand ritual',
      creativeIntent: 'Dispensing',
      evidenceAttributes: IMAGE_MD_CELR_ATTRIBUTES,
    });
    assert.equal(multiIntervention.ok, false);
    assert.equal(multiIntervention.code, 'MULTIPLE_INTERVENTIONS_REQUESTED');
    assert.ok(multiIntervention.matchedCategories.includes('EXTRA_OR_DUPLICATE_PART'));
    assert.ok(multiIntervention.matchedCategories.includes('COLOR_OR_MATERIAL_DRIFT'));
  });

  it('FGR-06: fails closed when compiled feedback prompt exceeds 2800 UTF-8 bytes without dropping protected constraints', () => {
    const nearLimitPrompt = `${IMAGE_MD_OPEN_DROPPER_PROMPT}\n\nAdditional detail: ${'x'.repeat(1450)}`;
    assert.ok(Buffer.byteLength(nearLimitPrompt, 'utf8') > 2500);
    assert.ok(Buffer.byteLength(nearLimitPrompt, 'utf8') < 2800);

    const preview = previewFeedbackGuidedRegeneration({
      imageSnap: {
        ...makeOpenImageSnap(),
        compiledPrompt: nearLimitPrompt,
        compiledPromptHash: sha256Hex(nearLimitPrompt),
        compiledPromptBytes: Buffer.byteLength(nearLimitPrompt, 'utf8'),
      },
      approvedProfileVersion: 1,
      evidenceAttributes: IMAGE_MD_CELR_ATTRIBUTES,
      userReportedIssue: 'Ảnh hiện tại bị dư nắp serum (ống dropper).',
      maxPromptBytes: 2800,
    });

    assert.equal(preview.supported, false);
    assert.equal(preview.rejectionCode, 'PROMPT_BYTE_BUDGET_EXCEEDED');
    assert.ok((preview.promptBytes ?? 0) > 2800);

    assert.throws(
      () =>
        buildTargetedRegenerationPlan({
          imageSnap: {
            ...makeOpenImageSnap(),
            compiledPrompt: nearLimitPrompt,
            compiledPromptHash: sha256Hex(nearLimitPrompt),
            compiledPromptBytes: Buffer.byteLength(nearLimitPrompt, 'utf8'),
          },
          refinementIntent: 'FEEDBACK_GUIDED_CORRECTION',
          sourceVersionId: VER1_ID,
          approvedProfileVersion: 1,
          evidenceAttributes: IMAGE_MD_CELR_ATTRIBUTES,
          existingAttemptSeeds: [103],
          userReportedIssue: 'Ảnh hiện tại bị dư nắp serum (ống dropper).',
          maxPromptBytes: 2800,
        }),
      (err: unknown) =>
        err instanceof DesignDomainError
        && err.code === 'VALIDATION_ERROR'
        && err.details?.errorCode === 'PROMPT_BYTE_BUDGET_EXCEEDED',
    );
  });

  it('FGR-07: keeps SAME_CONCEPT_VARIATION seed-only and byte-identical to source prompt', () => {
    const snap = makeOpenImageSnap();
    const { plan } = buildTargetedRegenerationPlan({
      imageSnap: snap,
      refinementIntent: 'SAME_CONCEPT_VARIATION',
      sourceVersionId: VER1_ID,
      approvedProfileVersion: 1,
      evidenceAttributes: IMAGE_MD_CELR_ATTRIBUTES,
      existingAttemptSeeds: [103],
      userReportedIssue: null,
    });

    assert.equal(plan.refinementIntent, 'SAME_CONCEPT_VARIATION');
    assert.equal(plan.seedPolicy, 'NEW_VARIATION_SEED');
    assert.equal(plan.compiledPrompt, snap.compiledPrompt);
    assert.equal(plan.compiledPromptHash, snap.compiledPromptHash);
    assert.equal(plan.originalSeed, 103);
    assert.equal(plan.seed, 203);
    assert.equal(plan.feedbackCategory, null);
    assert.equal(plan.appliedFeedbackCorrection, null);
  });
});

describe('RECUT-DG-FEEDBACK-GUIDED-REGEN-01 — Lineage, Preview Service & End-to-End Worker Payload Diff', () => {
  function makeServiceAndOrchestratorFixture() {
    const openSnap = makeOpenImageSnap();
    const closedSnap = makeClosedImageSnap();

    const campaign: StoredCampaignRecord = {
      id: CAMPAIGN_ID,
      projectId: 'proj-fgr-1',
      productId: 'prod-fgr-1',
      ownerUserId: OWNER,
      title: 'IMAGE MD Serum Campaign',
      state: 'READY',
      revision: 6,
      referenceIds: ['med-1', 'med-2'],
      primaryMediaId: 'med-1',
      approvedProfileId: 'prof-1',
      approvedVisualProfileId: 'vp-1',
      identityDigest: 'a'.repeat(64),
      settings: {
        themeId: 'sculptural-luxury',
        requestedRoles: ['hero', 'lifestyle'],
        includeContent: false,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
      createdAt: NOW,
      updatedAt: NOW,
    };

    const snapshot: AdaptiveExecutionSnapshot = {
      schemaVersion: 'adaptive-execution-snapshot.v1',
      campaignId: CAMPAIGN_ID,
      generationId: GENERATION_ID,
      planId: 'plan-fgr-1',
      planRevision: 1,
      planDigest: 'c'.repeat(64),
      trustedContextDigest: 'd'.repeat(64),
      productProfileVersionId: 'prof-1',
      approvedProfileVersion: 1,
      approvedVisualProfileId: 'vp-1',
      themeId: 'sculptural-luxury',
      compilerVersion: 'design-image-compiler.v3.1-bilingual',
      plannerPromptVersion: 'adaptive-planner.v1',
      workerProfileId: WORKER_PROFILE.id,
      workerSimulated: true,
      aspectRatio: '1:1',
      width: 1024,
      height: 1024,
      admittedAt: NOW.toISOString(),
      images: [closedSnap, openSnap],
    };

    const generation: StoredGenerationRecord = {
      id: GENERATION_ID,
      campaignId: CAMPAIGN_ID,
      generationNo: 1,
      revision: 1,
      snapshotDigest: 'e'.repeat(64),
      title: campaign.title,
      settings: { ...campaign.settings },
      frozenContext: {
        visualProfileId: 'vp-1',
        visualFacts: [],
        profile: {
          id: 'prof-1',
          version: 1,
          provenance: {
            provider: 'mock',
            model: 'mock-v1',
            promptVersion: 'v1',
            inputDigest: 'a'.repeat(64),
            createdAt: NOW.toISOString(),
            simulated: true,
            configurationVersion: 'v1',
          },
        },
      } as unknown as StoredGenerationRecord['frozenContext'],
      plan: {
        generationId: GENERATION_ID,
        concept: 'Sculptural Luxury',
        theme: {
          themeId: 'sculptural-luxury',
          themeRevision: 1,
          mood: '',
          palette: [],
          materials: [],
          lighting: '',
          composition: '',
        },
        assets: [],
        adaptiveExecutionSnapshot: snapshot,
      } as unknown as StoredGenerationRecord['plan'],
      planDigest: 'c'.repeat(64),
      eligibilityDigest: 'f'.repeat(64),
      acceptedFallbacks: [],
      initialOutcome: 'COMPLETED',
      contentStatus: 'DISABLED',
      createdAt: NOW,
      updatedAt: NOW,
    };

    // V2 was a variation of V1 with a DIFFERENT seed (203) and its own compiled prompt/seed lineage
    const v2Prompt = `${openSnap.compiledPrompt}\n\nBackground restraint: Keep the surrounding backdrop and surface clean, uncluttered, and free of extraneous, stray, or unintended background props so the hero product remains the sole visual focus.`;
    const v2TargetedPlan: TargetedRegenerationPlan = {
      schemaVersion: TARGETED_REGENERATION_PROVENANCE_VERSION,
      refinementIntent: 'SAME_CONCEPT_VARIATION',
      interventionMode: 'BASELINE_V3_1',
      compilerVersion: 'design-image-compiler.v3.1-bilingual',
      applicabilityStatus: 'APPLICABLE',
      sourceVersionId: VER1_ID,
      originalPromptHash: openSnap.compiledPromptHash,
      compiledPrompt: v2Prompt,
      compiledPromptHash: sha256Hex(v2Prompt),
      compiledPromptBytes: Buffer.byteLength(v2Prompt, 'utf8'),
      originalSeed: 103,
      seed: 203,
      seedPolicy: 'NEW_VARIATION_SEED',
      sourceObservationIds: [],
      sourceFactIds: [],
      userReportedIssue: null,
      feedbackCategory: null,
      appliedFeedbackCorrection: null,
      proposedChangeSummary: 'Variation V2 with seed 203',
    };

    const slots: StoredSlotRecord[] = [
      {
        id: SLOT_CLOSED_ID,
        generationId: GENERATION_ID,
        ordinal: 1,
        requestedRole: 'hero',
        effectiveRole: 'hero',
        jobState: 'READY',
        revision: 2,
        currentVersionId: 'ver-closed-1',
        candidateVersionId: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: SLOT_OPEN_ID,
        generationId: GENERATION_ID,
        ordinal: 3,
        requestedRole: 'lifestyle',
        effectiveRole: 'lifestyle',
        jobState: 'READY',
        revision: 4,
        currentVersionId: VER1_ID,
        candidateVersionId: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    const versionsBySlot = new Map<string, StoredAssetVersionRecord[]>([
      [
        SLOT_CLOSED_ID,
        [
          {
            id: 'ver-closed-1',
            slotId: SLOT_CLOSED_ID,
            attemptId: 'att-closed-1',
            version: 1,
            outputKind: 'IMAGE',
            artifactAssetId: 'asset-closed-1',
            thumbnailAssetId: null,
            reviewState: 'APPROVED',
            exportEligible: true,
            provenance: {},
            createdAt: NOW,
          },
        ],
      ],
      [
        SLOT_OPEN_ID,
        [
          {
            id: VER1_ID,
            slotId: SLOT_OPEN_ID,
            attemptId: 'att-open-1',
            version: 1,
            outputKind: 'IMAGE',
            artifactAssetId: ASSET1_ID,
            thumbnailAssetId: null,
            reviewState: 'APPROVED',
            exportEligible: true,
            provenance: {},
            createdAt: NOW,
          },
          {
            id: VER2_ID,
            slotId: SLOT_OPEN_ID,
            attemptId: 'att-open-2',
            version: 2,
            outputKind: 'IMAGE',
            artifactAssetId: ASSET2_ID,
            thumbnailAssetId: null,
            reviewState: 'PENDING',
            exportEligible: false,
            provenance: {
              targetedRegeneration: v2TargetedPlan,
            },
            createdAt: NOW,
          },
        ],
      ],
    ]);

    const attempts: StoredAttemptRecord[] = [
      {
        id: 'att-open-1',
        slotId: SLOT_OPEN_ID,
        jobId: 'job-primary',
        attemptNo: 1,
        state: 'SUCCEEDED',
        specDigest: '1'.repeat(64),
        requestDigest: '2'.repeat(64),
        compiledSpec: null,
        workerEpoch: 'epoch-1',
        workerRemoteId: 'rem-1',
        stagedRefs: null,
        receiptExpiresAt: null,
        downloadExpiresAt: null,
        leaseToken: null,
        leaseExpiresAt: null,
        provenance: {},
        errorCode: null,
        errorRetryable: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'att-open-2',
        slotId: SLOT_OPEN_ID,
        jobId: 'job-v2',
        attemptNo: 2,
        state: 'SUCCEEDED',
        specDigest: '3'.repeat(64),
        requestDigest: '4'.repeat(64),
        compiledSpec: null,
        workerEpoch: 'epoch-1',
        workerRemoteId: 'rem-2',
        stagedRefs: null,
        receiptExpiresAt: null,
        downloadExpiresAt: null,
        leaseToken: null,
        leaseExpiresAt: null,
        provenance: {
          targetedRegeneration: v2TargetedPlan,
        },
        errorCode: null,
        errorRetryable: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    const primaryJob: StoredJobRecord = {
      id: 'job-primary',
      campaignId: CAMPAIGN_ID,
      generationId: GENERATION_ID,
      slotId: null,
      operation: 'CAMPAIGN',
      state: 'SUCCEEDED',
      stage: null,
      attempt: 1,
      maxAttempts: 2,
      revision: 3,
      simulated: true,
      leaseToken: null,
      leaseExpiresAt: null,
      nextRunAt: null,
      resultAnalysisId: null,
      resultVersionId: null,
      errorCode: null,
      errorMessage: null,
      errorRetryable: null,
      requestId: null,
      createdAt: NOW,
      updatedAt: NOW,
      startedAt: NOW,
      completedAt: NOW,
    };

    const jobs: StoredJobRecord[] = [primaryJob];
    const idempotency = new Map<string, unknown>();
    const dummyPng = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex',
    );
    const dummyPngSha = sha256Hex(dummyPng);
    const pinnedRefs: StoredPinnedReferenceRecord[] = [
      {
        id: 'pin-1',
        scopeKind: 'GENERATION',
        scopeId: GENERATION_ID,
        ordinal: 1,
        mediaId: 'med-1',
        assetId: 'deriv-1',
        sourceSha256: '1'.repeat(64),
        derivativeSha256: dummyPngSha,
        mimeType: 'image/png',
        sizeBytes: dummyPng.length,
        width: 1024,
        height: 1024,
        isPrimary: true,
        storageKey: 'design/ref-1.png',
        createdAt: NOW,
      },
      {
        id: 'pin-2',
        scopeKind: 'GENERATION',
        scopeId: GENERATION_ID,
        ordinal: 2,
        mediaId: 'med-2',
        assetId: 'deriv-2',
        sourceSha256: '2'.repeat(64),
        derivativeSha256: dummyPngSha,
        mimeType: 'image/png',
        sizeBytes: dummyPng.length,
        width: 1024,
        height: 1024,
        isPrimary: false,
        storageKey: 'design/ref-2.png',
        createdAt: NOW,
      },
    ];

    const assets = new Map<string, DesignStoredAssetMeta>([
      [ASSET1_ID, { id: ASSET1_ID, mimeType: 'image/png', sizeBytes: 1024, sha256: '1'.repeat(64), width: 1024, height: 1024 }],
      [ASSET2_ID, { id: ASSET2_ID, mimeType: 'image/png', sizeBytes: 1024, sha256: '2'.repeat(64), width: 1024, height: 1024 }],
      ['asset-closed-1', { id: 'asset-closed-1', mimeType: 'image/png', sizeBytes: 1024, sha256: '3'.repeat(64), width: 1024, height: 1024 }],
    ]);

    const store = {
      async transaction<T>(fn: (tx: DesignGenerationStore) => Promise<T>): Promise<T> {
        return fn(store as unknown as DesignGenerationStore);
      },
      async findOwnedCampaign(ownerUserId: string, campaignId: string) {
        return ownerUserId === OWNER && campaignId === CAMPAIGN_ID ? campaign : undefined;
      },
      async findCampaignById(campaignId: string) {
        return campaignId === CAMPAIGN_ID ? campaign : undefined;
      },
      async findGenerationById(campaignId: string, generationId: string) {
        return campaignId === CAMPAIGN_ID && generationId === GENERATION_ID ? generation : undefined;
      },
      async findPrimaryJobForGeneration() {
        return primaryJob;
      },
      async findJobById(jobId: string) {
        return jobs.find((j) => j.id === jobId);
      },
      async claimNextDueJob(claimedAt: Date, leaseToken: string, leaseExpiresAt: Date) {
        const queued = jobs.find((j) => j.state === 'QUEUED');
        if (!queued) return undefined;
        (queued as { state: StoredJobRecord['state'] }).state = 'RUNNING';
        (queued as { leaseToken: string | null }).leaseToken = leaseToken;
        (queued as { leaseExpiresAt: Date | null }).leaseExpiresAt = leaseExpiresAt;
        (queued as { startedAt: Date | null }).startedAt = claimedAt;
        (queued as { updatedAt: Date }).updatedAt = claimedAt;
        (queued as { attempt: number }).attempt += 1;
        (queued as { revision: number }).revision += 1;
        return queued;
      },
      async lockJob(jobId: string) {
        return jobs.find((j) => j.id === jobId);
      },
      async listSlotsByGeneration() {
        return slots;
      },
      async findSlotById(slotId: string) {
        return slots.find((s) => s.id === slotId);
      },
      async lockOwnedSlot(ownerUserId: string, campaignId: string, generationId: string, slotId: string) {
        if (ownerUserId !== OWNER || campaignId !== CAMPAIGN_ID || generationId !== GENERATION_ID) return undefined;
        return slots.find((s) => s.id === slotId);
      },
      async findActiveJobs() {
        return jobs.filter((j) => j.state === 'QUEUED' || j.state === 'RUNNING' || j.state === 'CANCEL_PENDING');
      },
      async listAttemptsBySlot(slotId: string) {
        return attempts.filter((a) => a.slotId === slotId);
      },
      async listAttemptsByJob(jobId: string) {
        return attempts.filter((a) => a.jobId === jobId);
      },
      async listAssetVersionsBySlot(slotId: string) {
        return versionsBySlot.get(slotId) ?? [];
      },
      async listPinnedReferences() {
        return pinnedRefs;
      },
      async findAssetsByIds() {
        return assets;
      },
      async findLatestAnalysisByCampaign() {
        return undefined;
      },
      async findVisualProfileById() {
        return undefined;
      },
      async findAnalysisById() {
        return undefined;
      },
      async findIdempotencyKey(_owner: string, _op: string, _target: string, key: string) {
        return idempotency.get(key);
      },
      async recordIdempotencyKey(record: { idempotencyKey: string }) {
        idempotency.set(record.idempotencyKey, record);
      },
      async insertJob(job: StoredJobRecord) {
        jobs.push(job);
        return job;
      },
      async transitionJobState(patch: {
        jobId: string;
        expectedRevision: number;
        state: StoredJobRecord['state'];
        stage: StoredJobRecord['stage'];
        leaseToken?: string | null;
        leaseExpiresAt?: Date | null;
        resultVersionId?: string | null;
        errorCode?: string | null;
        errorMessage?: string | null;
        errorRetryable?: boolean | null;
      }) {
        const job = jobs.find((j) => j.id === patch.jobId);
        if (!job || job.revision !== patch.expectedRevision) return false;
        (job as { state: StoredJobRecord['state'] }).state = patch.state;
        (job as { stage: StoredJobRecord['stage'] }).stage = patch.stage;
        if (patch.leaseToken !== undefined) (job as { leaseToken: string | null }).leaseToken = patch.leaseToken;
        if (patch.leaseExpiresAt !== undefined) (job as { leaseExpiresAt: Date | null }).leaseExpiresAt = patch.leaseExpiresAt;
        if (patch.resultVersionId !== undefined) (job as { resultVersionId: string | null }).resultVersionId = patch.resultVersionId;
        if (patch.errorCode !== undefined) (job as { errorCode: string | null }).errorCode = patch.errorCode;
        if (patch.errorMessage !== undefined) (job as { errorMessage: string | null }).errorMessage = patch.errorMessage;
        if (patch.errorRetryable !== undefined) (job as { errorRetryable: boolean | null }).errorRetryable = patch.errorRetryable;
        (job as { revision: number }).revision += 1;
        return true;
      },
      async nextAssetVersionNo(slotId: string) {
        const list = versionsBySlot.get(slotId) ?? [];
        return list.reduce((max, item) => Math.max(max, item.version), 0) + 1;
      },
      async findAssetVersionByAttemptId(attemptId: string) {
        for (const list of versionsBySlot.values()) {
          const found = list.find((v) => v.attemptId === attemptId);
          if (found) return found;
        }
        return undefined;
      },
      async updateJobState(patch: { jobId: string; state: StoredJobRecord['state']; stage?: StoredJobRecord['stage']; resultVersionId?: string | null; leaseToken?: string | null }) {
        const job = jobs.find((j) => j.id === patch.jobId);
        if (!job) return false;
        (job as { state: StoredJobRecord['state'] }).state = patch.state;
        if (patch.stage !== undefined) (job as { stage: StoredJobRecord['stage'] }).stage = patch.stage;
        if (patch.leaseToken !== undefined) (job as { leaseToken: string | null }).leaseToken = patch.leaseToken;
        if (patch.resultVersionId !== undefined) (job as { resultVersionId: string | null }).resultVersionId = patch.resultVersionId;
        (job as { revision: number }).revision += 1;
        return true;
      },
      async renewJobLease() {
        return true;
      },
      async insertAttempt(attempt: StoredAttemptRecord) {
        attempts.push(attempt);
        return attempt;
      },
      async updateAttemptState(patch: Partial<StoredAttemptRecord> & { attemptId: string }) {
        const target = attempts.find((a) => a.id === patch.attemptId);
        if (!target) return;
        Object.assign(target, patch);
      },
      async updateSlotState(patch: {
        slotId: string;
        expectedRevision: number;
        jobState: StoredSlotRecord['jobState'];
        currentVersionId?: string | null;
        candidateVersionId?: string | null;
      }) {
        const slot = slots.find((s) => s.id === patch.slotId);
        if (!slot || slot.revision !== patch.expectedRevision) return false;
        (slot as { jobState: StoredSlotRecord['jobState'] }).jobState = patch.jobState;
        (slot as { revision: number }).revision += 1;
        if (patch.currentVersionId !== undefined) {
          (slot as { currentVersionId: string | null }).currentVersionId = patch.currentVersionId;
        }
        if (patch.candidateVersionId !== undefined) {
          (slot as { candidateVersionId: string | null }).candidateVersionId = patch.candidateVersionId;
        }
        return true;
      },
      async insertAssetAndVersion(input: {
        assetId: string;
        mimeType: 'image/png' | 'image/webp';
        sizeBytes: number;
        width: number;
        height: number;
        sha256: string;
        version: StoredAssetVersionRecord;
      }) {
        assets.set(input.assetId, {
          id: input.assetId,
          mimeType: input.mimeType,
          sizeBytes: input.sizeBytes,
          sha256: input.sha256,
          width: input.width,
          height: input.height,
        });
        const list = versionsBySlot.get(input.version.slotId) ?? [];
        list.push(input.version);
        versionsBySlot.set(input.version.slotId, list);
      },
      async recordPendingStorageIntent() {},
      async settlePendingStorageIntent() {},
      async updateCampaignState() {
        return true;
      },
      async updateGenerationOutcome() {},
    } as unknown as DesignGenerationStore;

    return { store, campaign, generation, snapshot, openSnap, closedSnap, slots, versionsBySlot, attempts, jobs, pinnedRefs };
  }

  it('FGR-08: resolves source version V2 effective prompt and seed (203) instead of V1 (103) for preview and regeneration', async () => {
    const fixture = makeServiceAndOrchestratorFixture();
    const service = new DesignCampaignService(fixture.store, {} as DesignMediaPort, {
      clock: () => NOW,
      workerSimulated: true,
    });

    // Preview targeting V2 specifically
    const preview = await service.previewDesignAdaptiveAssetRefinement(
      OWNER,
      CAMPAIGN_ID,
      GENERATION_ID,
      SLOT_OPEN_ID,
      {
        sourceOutputAssetVersionId: VER2_ID,
        userReportedIssue: 'Ảnh hiện tại bị dư nắp serum (ống dropper).',
      },
    );

    assert.equal(preview.supported, true);
    assert.equal(preview.defectCategory, 'EXTRA_OR_DUPLICATE_PART');
    assert.equal(preview.seedPolicy, 'LOCKED_TO_SOURCE_VERSION');
    assert.equal(preview.effectiveSeed, 203, 'preview must inherit V2 effective seed 203, not V1 seed 103');
    assert.equal(fixture.jobs.length, 1, 'preview must be strictly read-only and create zero jobs');

    // Submit FEEDBACK_GUIDED_CORRECTION targeting V2
    const accepted = await service.refineDesignAdaptiveAsset(
      OWNER,
      CAMPAIGN_ID,
      GENERATION_ID,
      SLOT_OPEN_ID,
      randomUUID(),
      {
        expectedSlotRevision: 4,
        refinementIntent: 'FEEDBACK_GUIDED_CORRECTION',
        sourceOutputAssetVersionId: VER2_ID,
        userReportedIssue: 'Ảnh hiện tại bị dư nắp serum (ống dropper).',
      },
    );

    assert.ok(accepted.jobId);
    const queuedAttempt = fixture.attempts.find((a) => a.jobId === accepted.jobId);
    assert.ok(queuedAttempt);
    const targeted = queuedAttempt.provenance?.targetedRegeneration as TargetedRegenerationPlan;
    assert.equal(targeted.refinementIntent, 'FEEDBACK_GUIDED_CORRECTION');
    assert.equal(targeted.sourceVersionId, VER2_ID);
    assert.equal(targeted.originalSeed, 203);
    assert.equal(targeted.seed, 203, 'controlled correction must keep source V2 seed unchanged');
    assert.equal(targeted.seedPolicy, 'LOCKED_TO_SOURCE_VERSION');
    assert.equal(targeted.feedbackCategory, 'EXTRA_OR_DUPLICATE_PART');
    // Must build upon V2's prompt (which already had Background restraint), NOT revert to V1!
    assert.match(targeted.compiledPrompt, /Background restraint:/);
    assert.match(targeted.compiledPrompt, /Single-assembly integrity:/);
    assert.notEqual(targeted.compiledPromptHash, targeted.originalPromptHash);

    // Sibling slot must remain completely untouched
    const siblingSlot = fixture.slots.find((s) => s.id === SLOT_CLOSED_ID)!;
    assert.equal(siblingSlot.jobState, 'READY');
    assert.equal(siblingSlot.revision, 2);
    assert.equal(siblingSlot.currentVersionId, 'ver-closed-1');
  });

  it('FGR-09: proves compiled feedback-guided prompt reaches actual worker payload with identical seed, references, and inference settings', async () => {
    const fixture = makeServiceAndOrchestratorFixture();
    const service = new DesignCampaignService(fixture.store, {} as DesignMediaPort, {
      clock: () => NOW,
      workerSimulated: true,
    });

    const mockWorker = new MockDesignWorker();
    const workerCaps = await mockWorker.getCapabilities();
    const activeProfile = workerCaps.profiles[0]!;

    // Compute baseline original spec for V1 (seed 103) using exact same snapshot, active worker profile & defaults
    const pinnedByMedia = new Map(fixture.pinnedRefs.map((r) => [r.mediaId, r]));
    const inferenceDefaults = {
      steps: 4,
      sampler: 'euler',
      scheduler: 'simple',
      guidance: 1,
    };
    const originalBuilt = buildAdaptiveImageSpecFromSnapshot({
      generationId: GENERATION_ID,
      snapshot: fixture.snapshot,
      imageSnap: fixture.openSnap,
      slot: { id: SLOT_OPEN_ID, requestedRole: 'lifestyle', effectiveRole: 'lifestyle' },
      pinnedRefsByMediaId: pinnedByMedia,
      workerProfile: activeProfile,
      seed: fixture.openSnap.generationSettings.seed,
      inferenceDefaults,
    });

    // Queue FEEDBACK_GUIDED_CORRECTION from V1 with the IMAGE MD duplicate-dropper feedback
    const accepted = await service.refineDesignAdaptiveAsset(
      OWNER,
      CAMPAIGN_ID,
      GENERATION_ID,
      SLOT_OPEN_ID,
      randomUUID(),
      {
        expectedSlotRevision: 4,
        refinementIntent: 'FEEDBACK_GUIDED_CORRECTION',
        sourceOutputAssetVersionId: VER1_ID,
        userReportedIssue: 'Ảnh hiện tại bị dư nắp serum (ống dropper).',
      },
    );

    const capturedRequests: DesignWorkerRequest[] = [];
    const capturingWorker: DesignWorkerPort = {
      getHealth: () => mockWorker.getHealth(),
      getCapabilities: () => mockWorker.getCapabilities(),
      stageReference: (req) => mockWorker.stageReference(req),
      submitJob: async (req) => {
        capturedRequests.push(req.request);
        return mockWorker.submitJob(req);
      },
      readJob: (req) => mockWorker.readJob(req),
      readOutput: (req) => mockWorker.readOutput(req),
      cancelJob: (req) => mockWorker.cancelJob(req),
    };

    const dummyPng = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex',
    );
    const media: DesignMediaPort = {
      readAndVerifyPrivateBlob: async () => dummyPng,
      storePrivateBlob: async (input) => ({
        storageKey: input.storageKey ?? `design/${randomUUID()}.png`,
        sizeBytes: input.bytes.length,
        sha256: input.expectedSha256,
      }),
      deletePrivateBlobIfUnpinned: async () => {},
      verifyGeneratedImage: async (bytes, expected) => ({
        mime: 'image/png',
        sizeBytes: bytes.length,
        width: expected.width,
        height: expected.height,
        sha256: expected.expectedSha256,
      }),
      listOwnedProductMedia: async () => [],
      readOwnedMediaBytes: async () => undefined,
      normalizeAnalysisDerivative: async () => {
        throw new Error('not needed');
      },
    };

    const orchestrator = new DesignJobOrchestrator(
      fixture.store,
      media,
      new MockDesignAiCapabilities(),
      capturingWorker,
      {
        clock: () => NOW,
        inferenceDefaults,
        workerPollIntervalMs: 0,
      },
    );

    const processed = await orchestrator.processNext();
    assert.equal(processed, true, 'orchestrator must claim and process the queued ASSET_REGEN job');
    const regenJob = fixture.jobs.find((j) => j.id === accepted.jobId)!;
    assert.equal(regenJob.errorCode, null, `ASSET_REGEN job failed: ${regenJob.errorCode} — ${regenJob.errorMessage}`);

    assert.equal(capturedRequests.length, 1, 'exactly one worker request must be submitted');
    const workerReq = capturedRequests[0]!;

    // Verify ONLY the prompt intervention changed — seed, inference settings, model/workflow, and references are IDENTICAL!
    assert.notEqual(workerReq.prompt, originalBuilt.spec.prompt.text);
    assert.match(workerReq.prompt, /Single-assembly integrity:/);
    assert.match(workerReq.prompt, /strictly one serum bottle with exactly one dropper assembly in active open-bottle use/i);
    assert.doesNotMatch(workerReq.prompt, /Ảnh hiện tại bị dư nắp/);
    assert.ok(Buffer.byteLength(workerReq.prompt, 'utf8') <= 2800);

    assert.deepEqual(workerReq.inference, originalBuilt.spec.inference, 'seed, steps, sampler, scheduler, guidance, width, height must remain 100% identical');
    assert.equal(workerReq.inference.seed, 103);
    assert.equal(workerReq.workflowDigest, originalBuilt.spec.workflowDigest);
    assert.equal(workerReq.modelDigest, originalBuilt.spec.modelDigest);
    assert.equal(workerReq.profileId, originalBuilt.spec.modelProfileId);
    assert.equal(workerReq.references.length, originalBuilt.spec.bindings.length);
    assert.deepEqual(
      workerReq.references.map((r) => ({ slot: r.slot, sha256: r.sha256 })),
      originalBuilt.spec.bindings.map((b) => ({ slot: b.slot, sha256: b.sha256 })),
    );

    // Verify new immutable V3 version persisted alongside intact V1 & V2 and exposed via readDesignAdaptiveGenerationExecution
    const slotVersions = fixture.versionsBySlot.get(SLOT_OPEN_ID)!;
    assert.equal(slotVersions.length, 3);
    const v3 = slotVersions[2]!;
    assert.equal(v3.version, 3);
    const v3Prov = v3.provenance?.targetedRegeneration as TargetedRegenerationPlan;
    assert.equal(v3Prov.refinementIntent, 'FEEDBACK_GUIDED_CORRECTION');
    assert.equal(v3Prov.feedbackCategory, 'EXTRA_OR_DUPLICATE_PART');
    assert.equal(v3Prov.seedPolicy, 'LOCKED_TO_SOURCE_VERSION');
    assert.equal(v3Prov.sourceVersionId, VER1_ID);
    assert.equal(v3Prov.originalPromptHash, originalBuilt.spec.prompt.textDigest);
    assert.equal(v3Prov.compiledPromptHash, sha256Hex(workerReq.prompt));

    const executionView = await service.readDesignAdaptiveGenerationExecution(OWNER, CAMPAIGN_ID, GENERATION_ID);
    const openItem = executionView.items.find((i) => i.slotId === SLOT_OPEN_ID)!;
    const v3View = openItem.versions?.find((v) => v.version === 3);
    assert.ok(v3View);
    assert.equal(v3View.refinementIntent, 'FEEDBACK_GUIDED_CORRECTION');
    assert.equal(v3View.interventionMode, 'FEEDBACK_GUIDED_ONLY');
    assert.equal(v3View.seedPolicy, 'LOCKED_TO_SOURCE_VERSION');
    assert.equal(v3View.feedbackCategory, 'EXTRA_OR_DUPLICATE_PART');
    assert.ok(v3View.appliedFeedbackSummary && v3View.appliedFeedbackSummary.length > 0);
    assert.equal(openItem.selectedVersionId, VER1_ID, 'original V1 must stay selected until user explicitly confirms V3');
    assert.equal(openItem.candidateVersionId, v3.id);
  });
});
