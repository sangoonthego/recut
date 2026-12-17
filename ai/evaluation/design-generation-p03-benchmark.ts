import fluxProfileDoc from '../design-worker/flux3-int8-convrot-profile.json';
import type { CampaignPlan, CreativeContext, RequestedRole } from '../src/design-generation/baseline-planner';
import { getBaselineThemeProfile, getBaselineThemeSpec, type DesignThemeId } from '../src/design-generation/baseline-themes';
import { designDigest, validateDesign, type WorkerProfile } from '../src/design-generation/contract';
import { buildValidatedEvidencePool, evaluatePoolEligibility } from '../src/design-generation/evidence/evidence-pool';
import type { CampaignSelectedMediaInput } from '../src/design-generation/evidence/input-coverage';
import { buildAdaptiveAssetSpec, deriveProductSubject } from '../src/design-generation/planning/adaptive-role-policy';
import { validateCampaignPlan } from '../src/design-generation/planning/campaign-validator';
import { extractConceptFromAssetSpec } from '../src/design-generation/planning/creative-concept';
import { resolveCreativeIntent, type UserCreativePreferences } from '../src/design-generation/planning/creative-intent';
import { evaluateCampaignDiversity } from '../src/design-generation/planning/diversity-evaluator';
import { prepareDesignCampaign } from '../src/design-generation/prepare-campaign';

const liveProfile = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');

function sha(n: number): string {
  return n.toString(16).padStart(64, 'b');
}

function media(
  id: string,
  order: number,
  opts: Partial<CampaignSelectedMediaInput> = {},
): CampaignSelectedMediaInput {
  const digest = opts.derivativeSha256 ?? sha(order + 10);
  return {
    mediaId: id,
    inputOrder: order,
    contentDigest: digest,
    registered: true,
    retrievalStatus: 'RETRIEVED',
    validationStatus: 'VALID',
    derivativeAssetId: `drv_${id}`,
    derivativeSha256: digest,
    sizeBytes: opts.sizeBytes ?? 180_000,
    width: 1024,
    height: 1024,
    mimeType: 'image/png',
    quality: opts.quality ?? 'USABLE',
    userConfirmedIdentity: opts.userConfirmedIdentity ?? 'MATCH',
    explicitRoles: opts.explicitRoles,
    backgroundComplexity: opts.backgroundComplexity,
  };
}

function makeCtx(opts: {
  id: string;
  brand: string;
  name: string;
  productType: string;
  themeId: DesignThemeId;
  roles: RequestedRole[];
}): CreativeContext {
  const settings: CreativeContext['settings'] = {
    themeId: opts.themeId,
    requestedRoles: opts.roles,
    includeContent: false,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
  };
  const digest = designDigest(opts);
  return {
    generationId: opts.id,
    snapshotDigest: digest,
    profile: {
      id: `prof_${opts.id}`,
      projectId: 'proj_bench',
      productId: 'prd_bench',
      version: 1,
      facts: {
        brand: opts.brand,
        name: opts.name,
        category: 'Skincare',
        productType: opts.productType,
        summary: `${opts.brand} ${opts.name} daily skincare.`,
        benefits: ['hydration'],
        usps: ['gentle'],
        ingredients: [],
        claims: [],
        useCases: ['daily routine'],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'baseline',
        modelVersion: 'p03-benchmark',
        promptVersion: 'v1',
        configurationVersion: 'v1',
        inputDigest: digest,
        simulated: true,
        createdAt: '2026-12-17T00:00:00Z',
      },
      status: 'approved',
      confirmedAt: '2026-12-17T00:00:00Z',
    },
    visualProfileId: `vp_${opts.id}`,
    visualFacts: [],
    approvedFacts: [],
    settings,
  };
}

function replayPreP03Baseline(ctx: CreativeContext, roles: readonly RequestedRole[], availableRoles: readonly ('FRONT' | 'ALTERNATE' | 'PACKAGING' | 'HUMAN_SCALE' | 'APPLICATOR' | 'TEXTURE' | 'UNCLASSIFIED')[], fallbackRoles: readonly RequestedRole[]) {
  const theme = getBaselineThemeProfile(ctx.settings.themeId);
  const subject = deriveProductSubject(ctx);
  const roleSet = new Set(availableRoles);
  const assets = roles.map(requestedRole =>
    buildAdaptiveAssetSpec({
      requestedRole,
      effectiveRole: requestedRole === 'packaging' && fallbackRoles.includes('packaging') ? 'alternate-hero' : requestedRole,
      subject,
      theme: theme.dna,
      availableRoles: roleSet,
    }),
  );
  const concepts = assets.map(a => extractConceptFromAssetSpec(a, ctx.settings.themeId));
  return evaluateCampaignDiversity(concepts);
}

interface BenchmarkScenario {
  readonly name: string;
  readonly ctx: CreativeContext;
  readonly mediaInputs: readonly CampaignSelectedMediaInput[];
  readonly ackFallbacks?: readonly RequestedRole[];
  readonly userIntent?: UserCreativePreferences;
  readonly externalPlan?: CampaignPlan;
}

const scenarios: BenchmarkScenario[] = [
  {
    name: '1. Clinical Science 5-role (Historical Repetition Baseline)',
    ctx: makeCtx({ id: 'b1', brand: 'LabOne', name: 'Niacinamide Serum', productType: 'serum bottle', themeId: 'clinical-science', roles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] }), media('m2', 1, { explicitRoles: ['PACKAGING'] }), media('m3', 2, { explicitRoles: ['TEXTURE'] })],
  },
  {
    name: '2. Single-image Serum (Sculptural Luxury)',
    ctx: makeCtx({ id: 'b2', brand: 'Aera', name: 'Peptide Drops', productType: 'serum dropper bottle', themeId: 'sculptural-luxury', roles: ['hero', 'lifestyle', 'artistic'] }),
    mediaInputs: [media('m1', 0)],
  },
  {
    name: '3. Single-image Sunscreen (Optical Art)',
    ctx: makeCtx({ id: 'b3', brand: 'Helio', name: 'Mineral UV Shield', productType: 'sunscreen tube', themeId: 'optical-art', roles: ['hero', 'lifestyle', 'artistic'] }),
    mediaInputs: [media('m1', 0)],
  },
  {
    name: '4. Multi-view Moisturizer (Botanical Editorial)',
    ctx: makeCtx({ id: 'b4', brand: 'Nube', name: 'Barrier Cream', productType: 'moisturizer jar', themeId: 'botanical-editorial', roles: ['hero', 'packaging', 'lifestyle', 'artistic'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] }), media('m2', 1, { explicitRoles: ['ALTERNATE'] }), media('m3', 2, { explicitRoles: ['PACKAGING'] }), media('m4', 3, { explicitRoles: ['HUMAN_SCALE'] })],
  },
  {
    name: '5. Pump Bottle w/ Limited Quality (Abstract Liquid)',
    ctx: makeCtx({ id: 'b5', brand: 'Tide', name: 'Amino Gel Cleanser', productType: 'pump bottle', themeId: 'abstract-liquid', roles: ['hero', 'lifestyle', 'artistic'] }),
    mediaInputs: [media('m1', 0, { quality: 'LIMITED', backgroundComplexity: 'COMPLEX' }), media('m2', 1, { quality: 'UNUSABLE' })],
  },
  {
    name: '6. Ten-image Campaign w/ Late Evidence (Modern Bold)',
    ctx: makeCtx({ id: 'b6', brand: 'Velour', name: 'Silk Cushion Compact', productType: 'cosmetic compact', themeId: 'modern-bold', roles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'] }),
    mediaInputs: Array.from({ length: 10 }, (_, idx) => media(`m${idx}`, idx, { explicitRoles: idx === 0 ? ['FRONT'] : idx === 8 ? ['PACKAGING'] : idx === 9 ? ['TEXTURE'] : ['ALTERNATE'] })),
  },
  {
    name: '7. Missing Packaging (Explicit Alternate Hero Fallback)',
    ctx: makeCtx({ id: 'b7', brand: 'Ciel', name: 'Hydra Mist', productType: 'pump bottle', themeId: 'clinical-science', roles: ['hero', 'packaging', 'artistic'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    ackFallbacks: ['packaging'],
  },
  {
    name: '8. Missing Texture (Fail-Closed Eligibility)',
    ctx: makeCtx({ id: 'b8', brand: 'Ciel', name: 'Hydra Mist', productType: 'pump bottle', themeId: 'clinical-science', roles: ['hero', 'texture'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
  },
  {
    name: '9. External Plan w/ Repeated Concepts (Bounded Repair)',
    ctx: makeCtx({ id: 'b9', brand: 'Kora', name: 'Calm Serum', productType: 'serum bottle', themeId: 'clinical-science', roles: ['hero', 'artistic'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    externalPlan: {
      generationId: 'b9',
      concept: 'Duplicate external plan',
      theme: getBaselineThemeSpec('clinical-science'),
      assets: [
        { slotId: 'hero', requestedRole: 'hero', effectiveRole: 'hero', scene: 'Photograph one serum bottle upright, set in a frosted glass studio plinth.', framing: 'Medium; Eye-level; Centered', lighting: 'Cool light', requiredObjects: [{ name: 'serum bottle', count: 1 }], props: [], preferredReferences: ['FRONT'], requiredReferences: [] },
        { slotId: 'artistic', requestedRole: 'artistic', effectiveRole: 'artistic', scene: 'Photograph one serum bottle upright, set in a frosted glass studio plinth.', framing: 'Medium; Eye-level; Centered', lighting: 'Cool light', requiredObjects: [{ name: 'serum bottle', count: 1 }], props: [], preferredReferences: ['FRONT'], requiredReferences: [] },
      ],
    },
  },
  {
    name: '10. External Plan w/ Unsupported Packaging (Hard Reject)',
    ctx: makeCtx({ id: 'b10', brand: 'Kora', name: 'Calm Serum', productType: 'serum bottle', themeId: 'clinical-science', roles: ['hero'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    externalPlan: {
      generationId: 'b10',
      concept: 'Unsupported carton external plan',
      theme: getBaselineThemeSpec('clinical-science'),
      assets: [
        { slotId: 'hero', requestedRole: 'hero', effectiveRole: 'hero', scene: 'Photograph Calm Serum beside its retail carton on glass.', framing: 'Medium; Eye-level; Centered', lighting: 'Cool light', requiredObjects: [{ name: 'Calm Serum', count: 1 }], props: [], preferredReferences: ['FRONT'], requiredReferences: [] },
      ],
    },
  },
  {
    name: '11. Explicit User-Requested Scene Consistency',
    ctx: makeCtx({ id: 'b11', brand: 'Sol', name: 'Barrier Fluid', productType: 'sunscreen tube', themeId: 'clinical-science', roles: ['hero', 'artistic'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    userIntent: { intentionalConsistency: true, consistentEnvironmentCue: 'uniform matte white pedestal under fixed neutral softbox' },
  },
];

for (const sc of scenarios) {
  const pool = buildValidatedEvidencePool({
    inputRevision: `bench-${sc.ctx.generationId}`,
    textual: {
      brand: sc.ctx.profile.facts.brand,
      name: sc.ctx.profile.facts.name,
      category: sc.ctx.profile.facts.category,
      productType: sc.ctx.profile.facts.productType,
      themeId: sc.ctx.settings.themeId,
      requestedRoles: sc.ctx.settings.requestedRoles,
      acknowledgedFallbackRoles: sc.ackFallbacks ?? [],
    },
    mediaInputs: sc.mediaInputs,
    primaryMediaId: sc.mediaInputs[0].mediaId,
    profile: liveProfile,
  });
  const elg = evaluatePoolEligibility({ pool, requestedRoles: sc.ctx.settings.requestedRoles, profile: liveProfile });
  const pre = sc.externalPlan || elg.hasIneligible
    ? null
    : replayPreP03Baseline(sc.ctx, sc.ctx.settings.requestedRoles, elg.availableRoles, sc.ackFallbacks ?? []);

  if (elg.hasIneligible) {
    console.log(JSON.stringify({
      scenario: sc.name,
      status: 'INELIGIBLE_AS_EXPECTED',
      assignments: elg.eligibility.assignments,
      preScore: 'NOT_MEASURED',
      postScore: 'NOT_MEASURED',
    }));
    continue;
  }

  try {
    const prepared = prepareDesignCampaign({
      context: sc.ctx,
      plan: sc.externalPlan,
      references: pool.availableReferences,
      primaryMediaId: sc.mediaInputs[0].mediaId,
      evidencePool: pool,
      acknowledgedFallbackRoles: sc.ackFallbacks ?? [],
      userIntent: sc.userIntent,
      profile: liveProfile,
    });
    const promptBytes = prepared.slots.map(s => Buffer.byteLength(s.spec.prompt.text, 'utf8'));
    console.log(JSON.stringify({
      scenario: sc.name,
      status: 'PREPARED',
      roles: prepared.slots.map(s => `${s.requestedRole}->${s.effectiveRole}`),
      pre: pre ? { uniqEnv: pre.uniqueEnvironments, uniqComp: pre.uniqueCompositions, uniqScale: pre.uniqueShotScales, uniqMech: pre.uniqueVisualMechanisms, exactDup: pre.exactDuplicateCount, score: pre.structuralDiversityScore } : 'NOT_MEASURED',
      post: {
        uniqEnv: prepared.diversityReport.uniqueEnvironments,
        uniqComp: prepared.diversityReport.uniqueCompositions,
        uniqScale: prepared.diversityReport.uniqueShotScales,
        uniqMech: prepared.diversityReport.uniqueVisualMechanisms,
        exactDup: prepared.diversityReport.exactDuplicateCount,
        nearDup: prepared.diversityReport.nearDuplicatePairs.length,
        score: prepared.diversityReport.structuralDiversityScore,
        intentional: prepared.diversityReport.intentionalSimilarityApplied,
      },
      evidenceViolations: prepared.campaignValidation.evidenceConflicts.length,
      repairActions: prepared.repairReport.actions.length,
      bindings: prepared.slots.map(s => s.bindings.map(b => `${b.mediaId}:${b.role}`)),
      maxPromptBytes: Math.max(...promptBytes),
    }));
  } catch (err) {
    const intent = resolveCreativeIntent({ context: sc.ctx, theme: getBaselineThemeProfile(sc.ctx.settings.themeId).dna, availableRoles: new Set(elg.availableRoles), acknowledgedFallbackRoles: sc.ackFallbacks ?? [], evidencePool: pool, profile: liveProfile, userIntent: sc.userIntent });
    const val = sc.externalPlan ? validateCampaignPlan({ plan: sc.externalPlan, context: sc.ctx, eligibility: elg.eligibility, intent, planSource: 'EXTERNAL' }) : null;
    console.log(JSON.stringify({
      scenario: sc.name,
      status: 'REJECTED_AS_EXPECTED',
      error: err instanceof Error ? err.message : String(err),
      hardFailures: val?.hardFailures.map(f => f.code) ?? [],
    }));
  }
}
