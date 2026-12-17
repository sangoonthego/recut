import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  aggregateCampaignOutcome,
  assertMarketingCopyGrounded,
  canTransitionCopy,
  canTransitionParentJob,
  canTransitionSlot,
  canonicalJson,
  computeDesignEligibility,
  computeProgress,
  deriveParentStage,
  DesignDomainError,
  identityDigest,
  planDigest,
  snapshotDigest,
  specDigest,
  textDigest,
  validateAndResolveConfirmation,
  validateGenerationAdmission,
  workerRequestDigest,
  type DesignAnalysis,
  type DesignBaseProduct,
  type DesignSettings,
  type PrivateReferenceMetadata,
} from '../server/src/modules/design-generation';

const fixtures = JSON.parse(
  readFileSync(new URL('../contracts/fixtures/design-generation-v1.json', import.meta.url), 'utf8'),
) as {
  valid: { caseId: string; scope: string; schema: string; value: Record<string, unknown> }[];
};

function fixtureValue<T>(caseId: string): T {
  const found = fixtures.valid.find((row) => row.caseId === caseId);
  assert.ok(found, `Missing fixture ${caseId}`);
  return found.value as T;
}

const baseProduct: DesignBaseProduct = {
  id: 'prd_1',
  projectId: 'p_1',
  name: 'Bright Serum',
  brand: 'Example',
  category: 'Skincare',
  description: 'Serum dưỡng ẩm dịu nhẹ mỗi ngày.',
  benefits: ['Hỗ trợ dưỡng ẩm', 'Làm mềm bề mặt da'],
  ingredients: ['Niacinamide 5%', 'Ceramide NP'],
  claims: ['Phù hợp da nhạy cảm'],
  createdAt: '2026-12-15T10:00:00Z',
  updatedAt: '2026-12-15T10:00:00Z',
};

const defaultSettings: DesignSettings = {
  themeId: 'botanical-editorial',
  requestedRoles: ['hero', 'packaging'],
  includeContent: true,
  locale: 'vi-VN',
  platform: 'instagram',
  objective: 'awareness',
};

describe('Design Generation pure domain (DG-U01–DG-U05)', () => {
  it('DG-U01: canonical RFC 8785 digests match Design Generation contract fixtures 100%', () => {
    const compileOut = fixtureValue<{
      prompt: { text: string; textDigest: string };
      specDigest: string;
    }>('COMPILE-OUT');
    const workerSubmit = fixtureValue<{ requestDigest: string }>('WORKER-SUBMIT');
    const provenance = fixtureValue<{
      plan: Record<string, unknown>;
      planDigest: string;
      workerRequestDigest: string;
    }>('PROVENANCE');

    assert.equal(textDigest(compileOut.prompt.text), compileOut.prompt.textDigest);
    assert.equal(specDigest(compileOut as never), compileOut.specDigest);
    assert.equal(workerRequestDigest(workerSubmit as never), workerSubmit.requestDigest);
    assert.equal(workerRequestDigest(workerSubmit as never), provenance.workerRequestDigest);
    assert.equal(planDigest(provenance.plan as never), provenance.planDigest);

    // UTF-16 code-unit sorting places 'B' (66) before 'a' (97) and omits undefined keys.
    assert.equal(canonicalJson({ a: 1, B: 2, ignored: undefined, z: -0 }), '{"B":2,"a":1,"z":0}');

    const idDigestA = identityDigest({
      product: baseProduct,
      primaryMediaId: 'm_1',
      references: [
        { mediaId: 'm_1', sha256: 'a'.repeat(64) },
        { mediaId: 'm_2', sha256: 'b'.repeat(64) },
      ],
    });
    const idDigestReordered = identityDigest({
      product: baseProduct,
      primaryMediaId: 'm_1',
      references: [
        { mediaId: 'm_2', sha256: 'b'.repeat(64) },
        { mediaId: 'm_1', sha256: 'a'.repeat(64) },
      ],
    });
    assert.notEqual(idDigestA, idDigestReordered);

    const plannerIn = fixtureValue<{ context: Record<string, unknown> }>('PLANNER-IN');
    const snap1 = snapshotDigest(plannerIn.context as never);
    const snap2 = snapshotDigest({ ...plannerIn.context, snapshotDigest: '0'.repeat(64) } as never);
    assert.equal(snap1, snap2);
    assert.match(snap1, /^[a-f0-9]{64}$/);
  });

  it('DG-U02: confirmation validator enforces 1-1 fact decisions, MVP allowlist, claims, and required Profile fields', () => {
    const idDigest = identityDigest({
      product: baseProduct,
      primaryMediaId: 'm_1',
      references: [{ mediaId: 'm_1', sha256: 'a'.repeat(64) }],
    });

    const analysis: DesignAnalysis = {
      id: 'an_1',
      sourceDraftRevision: 2,
      identityDigest: idDigest,
      facts: [
        {
          factId: 'fact_1',
          field: 'container',
          value: 'amber glass bottle',
          origin: 'OBSERVED',
          evidence: [{ mediaId: 'm_1', observation: 'Amber glass visible.' }],
        },
        {
          factId: 'fact_2',
          field: 'label',
          value: 'Gloss lettering',
          origin: 'INFERRED',
          evidence: [{ mediaId: 'm_1', observation: 'Lettering visible.' }],
        },
        {
          factId: 'fact_3',
          field: 'materials',
          value: 'glass',
          origin: 'OBSERVED',
          evidence: [{ mediaId: 'm_1', observation: 'Glass body.' }],
        },
        {
          factId: 'fact_4',
          field: 'ingredients',
          value: 'Panthenol',
          origin: 'INFERRED',
          evidence: [{ mediaId: 'm_1', observation: 'Label text.' }],
        },
      ],
      missingFields: ['packaging'],
    };

    const resolved = validateAndResolveConfirmation({
      expectedRevision: 2,
      currentDraftRevision: 2,
      currentIdentityDigest: idDigest,
      analysis,
      analysisId: 'an_1',
      baseProduct,
      decisions: [
        { factId: 'fact_1', action: 'ACCEPT' },
        { factId: 'fact_2', action: 'REJECT' },
        { factId: 'fact_3', action: 'CORRECT', value: 'frosted amber glass' },
        { factId: 'fact_4', action: 'ACCEPT' },
      ],
    });
    assert.equal(resolved.visualFacts.length, 2);
    assert.deepEqual(
      resolved.visualFacts.map((item) => item.value),
      ['amber glass bottle', 'frosted amber glass'],
    );
    assert.ok(resolved.canonicalFacts.ingredients.includes('Panthenol'));
    assert.equal(resolved.approvedFacts.some((item) => item.factId === 'fact_2'), false);

    // Missing factId -> DESIGN_CONFIRMATION_INCOMPLETE
    assert.throws(
      () =>
        validateAndResolveConfirmation({
          expectedRevision: 2,
          currentDraftRevision: 2,
          currentIdentityDigest: idDigest,
          analysis,
          analysisId: 'an_1',
          baseProduct,
          decisions: [
            { factId: 'fact_1', action: 'ACCEPT' },
            { factId: 'fact_2', action: 'REJECT' },
            { factId: 'fact_3', action: 'ACCEPT' },
          ],
        }),
      (error: unknown) =>
        error instanceof DesignDomainError && error.code === 'DESIGN_CONFIRMATION_INCOMPLETE',
    );

    // Duplicate factId -> DESIGN_CONFIRMATION_INCOMPLETE
    assert.throws(
      () =>
        validateAndResolveConfirmation({
          expectedRevision: 2,
          currentDraftRevision: 2,
          currentIdentityDigest: idDigest,
          analysis,
          analysisId: 'an_1',
          baseProduct,
          decisions: [
            { factId: 'fact_1', action: 'ACCEPT' },
            { factId: 'fact_1', action: 'ACCEPT' },
            { factId: 'fact_2', action: 'REJECT' },
            { factId: 'fact_3', action: 'ACCEPT' },
          ],
        }),
      (error: unknown) =>
        error instanceof DesignDomainError && error.code === 'DESIGN_CONFIRMATION_INCOMPLETE',
    );

    // Unknown factId -> DESIGN_FACT_NOT_PERMITTED
    assert.throws(
      () =>
        validateAndResolveConfirmation({
          expectedRevision: 2,
          currentDraftRevision: 2,
          currentIdentityDigest: idDigest,
          analysis,
          analysisId: 'an_1',
          baseProduct,
          decisions: [
            { factId: 'fact_1', action: 'ACCEPT' },
            { factId: 'fact_2', action: 'REJECT' },
            { factId: 'fact_3', action: 'ACCEPT' },
            { factId: 'fact_999', action: 'ACCEPT' },
          ],
        }),
      (error: unknown) =>
        error instanceof DesignDomainError && error.code === 'DESIGN_FACT_NOT_PERMITTED',
    );

    // CORRECT on disallowed field (ingredients) -> DESIGN_FACT_NOT_PERMITTED
    assert.throws(
      () =>
        validateAndResolveConfirmation({
          expectedRevision: 2,
          currentDraftRevision: 2,
          currentIdentityDigest: idDigest,
          analysis,
          analysisId: 'an_1',
          baseProduct,
          decisions: [
            { factId: 'fact_1', action: 'ACCEPT' },
            { factId: 'fact_2', action: 'REJECT' },
            { factId: 'fact_3', action: 'ACCEPT' },
            { factId: 'fact_4', action: 'CORRECT', value: 'Retinol 10%' },
          ],
        }),
      (error: unknown) =>
        error instanceof DesignDomainError && error.code === 'DESIGN_FACT_NOT_PERMITTED',
    );

    // CORRECT injecting medical/clinical claim on allowed field (summary) -> DESIGN_FACT_NOT_PERMITTED
    const summaryAnalysis: DesignAnalysis = {
      id: 'an_2',
      sourceDraftRevision: 2,
      identityDigest: idDigest,
      facts: [
        {
          factId: 'fact_summary',
          field: 'summary',
          value: 'Serum dưỡng ẩm',
          origin: 'INFERRED',
          evidence: [{ mediaId: 'm_1', observation: 'Label.' }],
        },
      ],
      missingFields: [],
    };
    assert.throws(
      () =>
        validateAndResolveConfirmation({
          expectedRevision: 2,
          currentDraftRevision: 2,
          currentIdentityDigest: idDigest,
          analysis: summaryAnalysis,
          analysisId: 'an_2',
          baseProduct,
          decisions: [
            {
              factId: 'fact_summary',
              action: 'CORRECT',
              value: 'Chữa khỏi mụn dứt điểm 100% chứng minh lâm sàng',
            },
          ],
        }),
      (error: unknown) =>
        error instanceof DesignDomainError && error.code === 'DESIGN_FACT_NOT_PERMITTED',
    );

    // Missing required Profile fields after REJECT -> DESIGN_CONFIRMATION_INCOMPLETE
    const emptyBaseProduct: DesignBaseProduct = {
      ...baseProduct,
      brand: '',
      description: '',
    };
    assert.throws(
      () =>
        validateAndResolveConfirmation({
          expectedRevision: 2,
          currentDraftRevision: 2,
          currentIdentityDigest: idDigest,
          analysis: summaryAnalysis,
          analysisId: 'an_2',
          baseProduct: emptyBaseProduct,
          decisions: [{ factId: 'fact_summary', action: 'REJECT' }],
        }),
      (error: unknown) =>
        error instanceof DesignDomainError && error.code === 'DESIGN_CONFIRMATION_INCOMPLETE',
    );

    // Stale analysis -> DESIGN_ANALYSIS_STALE
    assert.throws(
      () =>
        validateAndResolveConfirmation({
          expectedRevision: 2,
          currentDraftRevision: 2,
          currentIdentityDigest: 'f'.repeat(64),
          analysis: summaryAnalysis,
          analysisId: 'an_2',
          baseProduct,
          decisions: [{ factId: 'fact_summary', action: 'ACCEPT' }],
        }),
      (error: unknown) =>
        error instanceof DesignDomainError && error.code === 'DESIGN_ANALYSIS_STALE',
    );
  });

  it('DG-U03: eligibility computes deterministic fallback exclusively for packaging -> alternate-hero and checks digest', () => {
    const frontOnly: PrivateReferenceMetadata[] = [
      {
        mediaId: 'm_1',
        sha256: 'a'.repeat(64),
        roles: ['FRONT'],
        identityMatch: 'MATCH',
        quality: 'USABLE',
        evidence: [],
      },
    ];
    const withPackaging: PrivateReferenceMetadata[] = [
      ...frontOnly,
      {
        mediaId: 'm_2',
        sha256: 'b'.repeat(64),
        roles: ['PACKAGING'],
        identityMatch: 'MATCH',
        quality: 'USABLE',
        evidence: [],
      },
    ];

    const idDigest1 = 'a'.repeat(64);
    const eligFallback = computeDesignEligibility({
      draftRevision: 3,
      identityDigest: idDigest1,
      confirmed: true,
      analysisId: 'an_1',
      visualProfileId: 'vp_1',
      settings: defaultSettings,
      selectedReferenceCount: 1,
      analyzedReferences: frontOnly,
    });
    assert.deepEqual(eligFallback.assignments, [
      { requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' },
      {
        requestedRole: 'packaging',
        effectiveRole: 'alternate-hero',
        status: 'FALLBACK',
        reason: 'MISSING_PACKAGING',
      },
    ]);

    // Changing theme or reference changes eligibilityDigest
    const eligThemeChanged = computeDesignEligibility({
      draftRevision: 3,
      identityDigest: idDigest1,
      confirmed: true,
      analysisId: 'an_1',
      visualProfileId: 'vp_1',
      settings: { ...defaultSettings, themeId: 'clinical-science' },
      selectedReferenceCount: 1,
      analyzedReferences: frontOnly,
    });
    assert.notEqual(eligFallback.digest, eligThemeChanged.digest);

    const eligRefChanged = computeDesignEligibility({
      draftRevision: 3,
      identityDigest: 'c'.repeat(64),
      confirmed: true,
      analysisId: 'an_1',
      visualProfileId: 'vp_1',
      settings: defaultSettings,
      selectedReferenceCount: 2,
      analyzedReferences: withPackaging,
    });
    assert.notEqual(eligFallback.digest, eligRefChanged.digest);
    assert.deepEqual(eligRefChanged.assignments, [
      { requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' },
      { requestedRole: 'packaging', effectiveRole: 'packaging', status: 'ELIGIBLE' },
    ]);

    // Texture without TEXTURE ref -> INELIGIBLE (MISSING_TEXTURE), never fallback
    const eligTextureMissing = computeDesignEligibility({
      draftRevision: 3,
      identityDigest: idDigest1,
      confirmed: true,
      analysisId: 'an_1',
      visualProfileId: 'vp_1',
      settings: { ...defaultSettings, requestedRoles: ['hero', 'texture'] },
      selectedReferenceCount: 1,
      analyzedReferences: frontOnly,
    });
    assert.deepEqual(eligTextureMissing.assignments[1], {
      requestedRole: 'texture',
      effectiveRole: null,
      status: 'INELIGIBLE',
      reason: 'MISSING_TEXTURE',
    });

    // Admission must require explicit fallback acknowledgment
    assert.throws(
      () =>
        validateGenerationAdmission({
          draftRevision: 3,
          draftState: 'READY',
          eligibility: eligFallback,
          request: {
            expectedRevision: 3,
            eligibilityDigest: eligFallback.digest,
            acceptedFallbackRoles: [],
          },
        }),
      (error: unknown) =>
        error instanceof DesignDomainError && error.code === 'DESIGN_FALLBACK_NOT_ACKNOWLEDGED',
    );

    const admitted = validateGenerationAdmission({
      draftRevision: 3,
      draftState: 'READY',
      eligibility: eligFallback,
      request: {
        expectedRevision: 3,
        eligibilityDigest: eligFallback.digest,
        acceptedFallbackRoles: ['packaging'],
      },
    });
    assert.deepEqual(admitted, [
      { ordinal: 1, requestedRole: 'hero', effectiveRole: 'hero' },
      { ordinal: 2, requestedRole: 'packaging', effectiveRole: 'alternate-hero' },
    ]);

    // Stale eligibility digest -> DESIGN_ELIGIBILITY_CHANGED
    assert.throws(
      () =>
        validateGenerationAdmission({
          draftRevision: 3,
          draftState: 'READY',
          eligibility: eligFallback,
          request: {
            expectedRevision: 3,
            eligibilityDigest: eligThemeChanged.digest,
            acceptedFallbackRoles: ['packaging'],
          },
        }),
      (error: unknown) =>
        error instanceof DesignDomainError && error.code === 'DESIGN_ELIGIBILITY_CHANGED',
    );
  });

  it('DG-U04: state machine, exclusive progress fold, stage derivation, and outcome aggregation', () => {
    // Parent job transitions
    assert.equal(canTransitionParentJob('QUEUED', 'RUNNING'), true);
    assert.equal(canTransitionParentJob('RUNNING', 'CANCEL_PENDING'), true);
    assert.equal(canTransitionParentJob('CANCEL_PENDING', 'CANCELLED'), true);
    assert.equal(canTransitionParentJob('FAILED_RETRYABLE', 'QUEUED'), true);
    assert.equal(canTransitionParentJob('SUCCEEDED', 'RUNNING'), false);
    assert.equal(canTransitionParentJob('CANCELLED', 'QUEUED'), false);

    // Slot transitions
    assert.equal(canTransitionSlot('QUEUED', 'RUNNING'), true);
    assert.equal(canTransitionSlot('RUNNING', 'VERIFYING'), true);
    assert.equal(canTransitionSlot('VERIFYING', 'REVIEW_REQUIRED'), true);
    assert.equal(canTransitionSlot('REVIEW_REQUIRED', 'READY'), true);
    assert.equal(canTransitionSlot('REVIEW_REQUIRED', 'FAILED_FINAL'), true);
    assert.equal(canTransitionSlot('READY', 'QUEUED'), false);
    assert.equal(canTransitionSlot('READY', 'QUEUED', { allowRegenerate: true }), true);

    // Copy branch transitions
    assert.equal(canTransitionCopy('DISABLED', 'QUEUED'), false);
    assert.equal(canTransitionCopy('QUEUED', 'RUNNING'), true);
    assert.equal(canTransitionCopy('RUNNING', 'READY'), true);
    assert.equal(canTransitionCopy('READY', 'QUEUED', { allowRegenerate: true }), true);

    // Exclusive progress fold
    const progress = computeProgress([
      'READY',
      'REVIEW_REQUIRED',
      'FAILED_FINAL',
      'CANCELLED',
      'FAILED_RETRYABLE',
    ]);
    assert.deepEqual(progress, {
      total: 5,
      ready: 1,
      reviewRequired: 1,
      failed: 1,
      cancelled: 1,
      pending: 1,
    });
    assert.equal(
      progress.ready + progress.reviewRequired + progress.failed + progress.cancelled + progress.pending,
      progress.total,
    );

    // Parent stage derivation
    assert.equal(deriveParentStage({ operation: 'CAMPAIGN', state: 'QUEUED' }), null);
    assert.equal(deriveParentStage({ operation: 'CAMPAIGN', state: 'SUCCEEDED' }), null);
    assert.equal(deriveParentStage({ operation: 'ANALYSIS', state: 'RUNNING' }), 'ANALYZING');
    assert.equal(
      deriveParentStage({ operation: 'CAMPAIGN', state: 'RUNNING', planPersisted: false }),
      'PLANNING',
    );
    assert.equal(
      deriveParentStage({
        operation: 'CAMPAIGN',
        state: 'RUNNING',
        planPersisted: true,
        hasPendingCompile: true,
      }),
      'COMPILING',
    );
    assert.equal(
      deriveParentStage({
        operation: 'CAMPAIGN',
        state: 'RUNNING',
        planPersisted: true,
        slotStates: ['READY', 'RUNNING'],
        contentStatus: 'QUEUED',
      }),
      'GENERATING',
    );
    assert.equal(
      deriveParentStage({
        operation: 'CAMPAIGN',
        state: 'RUNNING',
        planPersisted: true,
        slotStates: ['READY', 'VERIFYING'],
        contentStatus: 'QUEUED',
      }),
      'VERIFYING',
    );
    assert.equal(
      deriveParentStage({
        operation: 'CAMPAIGN',
        state: 'RUNNING',
        planPersisted: true,
        slotStates: ['READY', 'READY'],
        contentStatus: 'RUNNING',
      }),
      'WRITING',
    );

    // Outcome aggregation
    assert.equal(
      aggregateCampaignOutcome({
        slots: [{ jobState: 'RUNNING' }],
        contentStatus: 'READY',
      }),
      null,
    );
    assert.equal(
      aggregateCampaignOutcome({
        slots: [{ jobState: 'READY' }, { jobState: 'READY' }],
        contentStatus: 'READY',
      }),
      'COMPLETED',
    );
    assert.equal(
      aggregateCampaignOutcome({
        slots: [{ jobState: 'FAILED_FINAL' }, { jobState: 'REVIEW_REQUIRED' }],
        contentStatus: 'READY',
      }),
      'REVIEW_REQUIRED',
    );
    assert.equal(
      aggregateCampaignOutcome({
        slots: [{ jobState: 'READY' }, { jobState: 'FAILED_FINAL' }],
        contentStatus: 'FAILED_FINAL',
      }),
      'PARTIALLY_COMPLETED',
    );
    assert.equal(
      aggregateCampaignOutcome({
        slots: [{ jobState: 'FAILED_FINAL' }],
        contentStatus: 'DISABLED',
      }),
      'FAILED',
    );
    assert.equal(
      aggregateCampaignOutcome({
        cancelledRun: true,
        slots: [{ jobState: 'READY' }, { jobState: 'CANCELLED' }],
        contentStatus: 'CANCELLED',
      }),
      'CANCELLED',
    );
  });

  it('DG-U05: Vietnamese copy grounding accepts approved facts and blocks medical/ungrounded claims', () => {
    const approvedFacts = [
      { factId: 'fact_1', field: 'ingredients' as const, value: 'Niacinamide 5%' },
      { factId: 'fact_2', field: 'benefits' as const, value: 'Hỗ trợ dưỡng ẩm dịu nhẹ' },
    ];
    const approvedProfile = {
      name: baseProduct.name,
      brand: baseProduct.brand,
      category: baseProduct.category,
      summary: baseProduct.description,
      benefits: baseProduct.benefits,
      ingredients: baseProduct.ingredients,
      claims: baseProduct.claims,
      usps: [],
      useCases: [],
      targetAudience: baseProduct.targetAudience,
    };

    // Valid grounded copy using approvedFacts + supported 5%
    assert.doesNotThrow(() =>
      assertMarketingCopyGrounded({
        fields: {
          headline: 'Dưỡng ẩm dịu nhẹ cùng Bright Serum',
          caption: 'Công thức chứa Niacinamide 5% giúp hỗ trợ dưỡng ẩm mỗi ngày.',
          cta: 'Tìm hiểu thêm',
          hashtags: ['#BrightSerum', '#DưỡngDa'],
        },
        factIds: ['fact_1', 'fact_2'],
        approvedFacts,
        approvedProfile,
      }),
    );

    // Reject unknown factId
    assert.throws(
      () =>
        assertMarketingCopyGrounded({
          fields: {
            headline: 'Dưỡng ẩm dịu nhẹ',
            caption: 'Khám phá Bright Serum.',
            cta: 'Xem ngay',
            hashtags: ['#BrightSerum'],
          },
          factIds: ['fact_unapproved'],
          approvedFacts,
          approvedProfile,
        }),
      (error: unknown) =>
        error instanceof DesignDomainError && error.code === 'DESIGN_FACT_NOT_PERMITTED',
    );

    // Reject medical / disease cure / absolute claims
    for (const badCaption of [
      'Sản phẩm chữa khỏi mụn viêm tận gốc.',
      'Điều trị dứt điểm thâm nám sau 7 ngày.',
      'Hiệu quả 100% được chứng minh lâm sàng.',
      'Giảm giá 50% duy nhất hôm nay, freeship toàn quốc!',
      'Công thức Niacinamide 20% đậm đặc.',
    ]) {
      assert.throws(
        () =>
          assertMarketingCopyGrounded({
            fields: {
              headline: 'Bright Serum',
              caption: badCaption,
              cta: 'Tìm hiểu thêm',
              hashtags: ['#BrightSerum'],
            },
            factIds: [],
            approvedFacts,
            approvedProfile,
          }),
        (error: unknown) =>
          error instanceof DesignDomainError && error.code === 'DESIGN_FACT_NOT_PERMITTED',
        badCaption,
      );
    }
  });
});
