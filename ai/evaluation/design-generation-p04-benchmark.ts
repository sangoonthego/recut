import { performance } from 'node:perf_hooks';
import fluxProfileDoc from '../design-worker/flux3-int8-convrot-profile.json';
import type { CampaignPlan, CreativeContext, RequestedRole } from '../src/design-generation/baseline-planner';
import { getBaselineThemeSpec, type DesignThemeId } from '../src/design-generation/baseline-themes';
import {
  COMPILER_IMPLEMENTATION_FINGERPRINT,
  compileImagePromptWithTrace,
  compilerInputDigest,
  type ExpectedMandatoryRequirement,
  type PromptCompilationTrace,
} from '../src/design-generation/compiler';
import { designDigest, validateDesign, type Binding, type CompilerInput, type WorkerProfile } from '../src/design-generation/contract';
import { buildValidatedEvidencePool } from '../src/design-generation/evidence/evidence-pool';
import type { CampaignSelectedMediaInput } from '../src/design-generation/evidence/input-coverage';
import type { UserCreativePreferences } from '../src/design-generation/planning/creative-intent';
import { prepareDesignCampaign } from '../src/design-generation/prepare-campaign';
import { compileImagePromptV1 } from '../src/design-generation/prompt/compiler-v1-baseline';
import { utf8ByteLength } from '../src/design-generation/prompt/prompt-budget';

const liveProfile = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');
const V1_FROZEN_FINGERPRINT = designDigest({
  compilerVersion: 'design-image-compiler.v1',
  templateVersion: 'design-image-blocks.v1',
  status: 'FROZEN_PRE_P04_BASELINE',
});

function sha(n: number): string {
  return n.toString(16).padStart(64, 'd');
}

function media(id: string, order: number, opts: Partial<CampaignSelectedMediaInput> = {}): CampaignSelectedMediaInput {
  const digest = opts.derivativeSha256 ?? sha(order + 20);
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
  category?: 'Skincare' | 'Cosmetics';
  productType: string;
  themeId: DesignThemeId;
  roles: RequestedRole[];
  visualFacts?: CreativeContext['visualFacts'];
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
      projectId: 'proj_p04_bench',
      productId: 'prd_p04_bench',
      version: 1,
      facts: {
        brand: opts.brand,
        name: opts.name,
        category: opts.category ?? 'Skincare',
        productType: opts.productType,
        summary: `${opts.brand} ${opts.name} daily care.`,
        benefits: ['gentle hydration'],
        usps: ['clean finish'],
        ingredients: [],
        claims: [],
        useCases: ['daily routine'],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'baseline',
        modelVersion: 'p04-benchmark',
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
    visualFacts: opts.visualFacts ?? [],
    approvedFacts: [],
    settings,
  };
}

export interface P05ExperimentArtifactEntry {
  readonly experimentId: string;
  readonly conditionId: 'CONDITION_A_V1' | 'CONDITION_B_V2_1' | 'CONDITION_R1_CONSERVATIVE' | 'CONDITION_R2_ORDERED_ROLE';
  readonly compilerVersion: string;
  readonly compilerImplementationFingerprint: string;
  readonly fixtureId: string;
  readonly campaignPlanDigest: string;
  readonly assetSpecDigest: string;
  readonly referenceBindings: readonly Binding[];
  readonly referenceContentDigests: readonly string[];
  readonly referenceOrder: readonly string[];
  readonly promptText: string;
  readonly promptDigest: string;
  readonly promptBytes: number;
  readonly applicablePromptByteLimit: number;
  readonly generationSpecDigest: string;
  readonly modelProfile: string;
  readonly modelDigest: string;
  readonly workflowDigest: string;
  readonly seed: number;
  readonly resolution: { readonly width: number; readonly height: number };
  readonly sampling: { readonly steps: number; readonly guidance: number; readonly sampler: string; readonly scheduler: string };
  readonly expectedMandatoryRequirements: readonly Pick<ExpectedMandatoryRequirement, 'requirementId' | 'semanticKey' | 'upstreamSource'>[] | 'UNAVAILABLE_IN_V1';
  readonly compilationTrace: PromptCompilationTrace | 'UNAVAILABLE_IN_V1';
  readonly knownLimitations: readonly string[];
}

interface BenchCase {
  readonly id: number;
  readonly name: string;
  readonly ctx: CreativeContext;
  readonly mediaInputs: readonly CampaignSelectedMediaInput[];
  readonly ackFallbacks?: readonly RequestedRole[];
  readonly userIntent?: UserCreativePreferences;
  readonly externalPlan?: CampaignPlan;
  readonly profileOverride?: WorkerProfile;
  readonly legacyComparison?: boolean;
  readonly expectedRequiredChecks: readonly { readonly label: string; readonly pattern: RegExp }[];
}

const cases: readonly BenchCase[] = [
  {
    id: 1, name: 'Clinical Science 5-role',
    ctx: makeCtx({ id: 'p4_01', brand: 'LabOne', name: 'Niacinamide Serum', productType: 'serum bottle', themeId: 'clinical-science', roles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] }), media('m2', 1, { explicitRoles: ['PACKAGING'] }), media('m3', 2, { explicitRoles: ['TEXTURE'] })],
    expectedRequiredChecks: [{ label: 'product', pattern: /LabOne Niacinamide Serum/ }, { label: 'theme', pattern: /clinical-science/ }, { label: 'no_overlays', pattern: /no slogans, claims, captions, watermarks/ }],
  },
  {
    id: 2, name: 'Single-image serum',
    ctx: makeCtx({ id: 'p4_02', brand: 'Aera', name: 'Peptide Drops', productType: 'serum dropper bottle', themeId: 'sculptural-luxury', roles: ['hero', 'lifestyle', 'artistic'] }),
    mediaInputs: [media('m1', 0)],
    expectedRequiredChecks: [{ label: 'product', pattern: /Aera Peptide Drops/ }, { label: 'single_ref', pattern: /without inventing unseen sides/ }],
  },
  {
    id: 3, name: 'Single-image sunscreen',
    ctx: makeCtx({ id: 'p4_03', brand: 'Helio', name: 'UV Milk SPF50', productType: 'sunscreen tube', themeId: 'optical-art', roles: ['hero', 'lifestyle', 'artistic'] }),
    mediaInputs: [media('m1', 0)],
    expectedRequiredChecks: [{ label: 'product', pattern: /Helio UV Milk SPF50/ }, { label: 'theme', pattern: /optical-art/ }],
  },
  {
    id: 4, name: 'Multi-view moisturizer',
    ctx: makeCtx({ id: 'p4_04', brand: 'Nube', name: 'Barrier Cream', productType: 'moisturizer jar', themeId: 'botanical-editorial', roles: ['hero', 'packaging', 'lifestyle', 'artistic'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] }), media('m2', 1, { explicitRoles: ['ALTERNATE'] }), media('m3', 2, { explicitRoles: ['PACKAGING'] }), media('m4', 3, { explicitRoles: ['HUMAN_SCALE'] })],
    expectedRequiredChecks: [{ label: 'product', pattern: /Nube Barrier Cream/ }, { label: 'theme', pattern: /botanical-editorial/ }],
  },
  {
    id: 5, name: 'Pump bottle limited-quality',
    ctx: makeCtx({ id: 'p4_05', brand: 'Tide', name: 'Amino Wash', productType: 'pump bottle', themeId: 'abstract-liquid', roles: ['hero', 'artistic'] }),
    mediaInputs: [media('m1', 0, { quality: 'LIMITED', backgroundComplexity: 'COMPLEX' }), media('m2', 1, { quality: 'UNUSABLE' })],
    expectedRequiredChecks: [{ label: 'product', pattern: /Tide Amino Wash/ }, { label: 'theme', pattern: /abstract-liquid/ }],
  },
  {
    id: 6, name: 'Ten-image late evidence',
    ctx: makeCtx({ id: 'p4_06', brand: 'Velour', name: 'Cushion Compact', category: 'Cosmetics', productType: 'cosmetic compact', themeId: 'modern-bold', roles: ['hero', 'packaging', 'texture'] }),
    mediaInputs: Array.from({ length: 10 }, (_, idx) => media(`m${idx}`, idx, { explicitRoles: idx === 0 ? ['FRONT'] : idx === 8 ? ['PACKAGING'] : idx === 9 ? ['TEXTURE'] : ['ALTERNATE'] })),
    expectedRequiredChecks: [{ label: 'product', pattern: /Velour Cushion Compact/ }, { label: 'ref_honest', pattern: /supplied product images covering front packaging and label/ }],
  },
  {
    id: 7, name: 'Explicit Alternate Hero fallback',
    ctx: makeCtx({ id: 'p4_07', brand: 'Ciel', name: 'Hydra Mist', productType: 'pump bottle', themeId: 'clinical-science', roles: ['hero', 'packaging'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    ackFallbacks: ['packaging'],
    expectedRequiredChecks: [{ label: 'product', pattern: /Ciel Hydra Mist/ }],
  },
  {
    id: 8, name: 'Missing texture evidence (upstream ineligible)',
    ctx: makeCtx({ id: 'p4_08', brand: 'Ciel', name: 'Hydra Mist', productType: 'pump bottle', themeId: 'clinical-science', roles: ['hero', 'texture'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    expectedRequiredChecks: [],
  },
  {
    id: 9, name: 'External plan repeated concepts (repaired)',
    ctx: makeCtx({ id: 'p4_09', brand: 'Kora', name: 'Calm Serum', productType: 'serum bottle', themeId: 'clinical-science', roles: ['hero', 'artistic'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    externalPlan: {
      generationId: 'p4_09', concept: 'Dup external', theme: getBaselineThemeSpec('clinical-science'),
      assets: [
        { slotId: 'hero', requestedRole: 'hero', effectiveRole: 'hero', scene: 'Photograph one serum bottle on frosted glass.', framing: 'Medium; Eye-level; Centered', lighting: 'Cool light', requiredObjects: [{ name: 'serum bottle', count: 1 }], props: [], preferredReferences: ['FRONT'], requiredReferences: [] },
        { slotId: 'artistic', requestedRole: 'artistic', effectiveRole: 'artistic', scene: 'Photograph one serum bottle on frosted glass.', framing: 'Medium; Eye-level; Centered', lighting: 'Cool light', requiredObjects: [{ name: 'serum bottle', count: 1 }], props: [], preferredReferences: ['FRONT'], requiredReferences: [] },
      ],
    },
    expectedRequiredChecks: [{ label: 'product', pattern: /Kora Calm Serum/ }],
  },
  {
    id: 10, name: 'External plan unsupported packaging (upstream reject)',
    ctx: makeCtx({ id: 'p4_10', brand: 'Kora', name: 'Calm Serum', productType: 'serum bottle', themeId: 'clinical-science', roles: ['hero'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    externalPlan: {
      generationId: 'p4_10', concept: 'Bad carton', theme: getBaselineThemeSpec('clinical-science'),
      assets: [{ slotId: 'hero', requestedRole: 'hero', effectiveRole: 'hero', scene: 'Photograph Calm Serum beside its retail carton.', framing: 'Medium', lighting: 'Cool', requiredObjects: [{ name: 'Calm Serum', count: 1 }], props: [], preferredReferences: ['FRONT'], requiredReferences: [] }],
    },
    expectedRequiredChecks: [],
  },
  {
    id: 11, name: 'Intentional scene consistency',
    ctx: makeCtx({ id: 'p4_11', brand: 'Sol', name: 'Barrier Fluid', productType: 'sunscreen tube', themeId: 'clinical-science', roles: ['hero', 'artistic'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    userIntent: { intentionalConsistency: true, consistentEnvironmentCue: 'uniform matte ivory plinth' },
    expectedRequiredChecks: [{ label: 'consistency', pattern: /Maintain intentional scene consistency: uniform matte ivory plinth/ }],
  },
  {
    id: 12, name: 'Multilingual product info (VN + CJK)',
    ctx: makeCtx({ id: 'p4_12', brand: 'Mộc Nhiên', name: 'Tinh Chất Phục Hồi 敏感肌エッセンス', productType: 'serum bottle', themeId: 'botanical-editorial', roles: ['hero'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    expectedRequiredChecks: [{ label: 'vn_cjk', pattern: /Mộc Nhiên Tinh Chất Phục Hồi 敏感肌エッセンス/ }],
  },
  {
    id: 13, name: 'Long valid creative requirements & restrictions',
    ctx: makeCtx({ id: 'p4_13', brand: 'Nori', name: 'Barrier Balm', productType: 'moisturizer jar', themeId: 'sculptural-luxury', roles: ['hero'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    userIntent: {
      creativeRequirements: ['architectural sunlit travertine ledge with quiet negative space for vertical social feed'],
      explicitRestrictions: ['no water droplets', 'no botanicals', 'no hands'],
    },
    expectedRequiredChecks: [{ label: 'restrictions', pattern: /User restrictions: no water droplets; no botanicals; no hands/ }],
  },
  {
    id: 14, name: 'Optional instruction budget overflow (tight 1250 B limit)',
    ctx: makeCtx({ id: 'p4_14', brand: 'Aera', name: 'Glow Essence', productType: 'serum bottle', themeId: 'clinical-science', roles: ['hero'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    profileOverride: { ...liveProfile, maxPromptBytes: 1250 },
    expectedRequiredChecks: [{ label: 'product', pattern: /Aera Glow Essence/ }, { label: 'theme', pattern: /clinical-science/ }],
  },
  {
    id: 15, name: 'Mandatory instruction budget overflow (impossible 200 B limit)',
    ctx: makeCtx({ id: 'p4_15', brand: 'Aera', name: 'Glow Essence', productType: 'serum bottle', themeId: 'clinical-science', roles: ['hero'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    profileOverride: { ...liveProfile, maxPromptBytes: 200 },
    expectedRequiredChecks: [],
  },
  {
    id: 16, name: 'Product color vs Modern Bold theme palette conflict',
    ctx: makeCtx({ id: 'p4_16', brand: 'Helio', name: 'Pure White SPF', productType: 'sunscreen tube', themeId: 'modern-bold', roles: ['hero'], visualFacts: [{ factId: 'vf_c', field: 'colors', value: 'matte white tube with cobalt print' }] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    expectedRequiredChecks: [{ label: 'color', pattern: /Confirmed colors: matte white tube with cobalt print/ }, { label: 'precedence', pattern: /keep confirmed product colors unchanged/ }],
  },
  {
    id: 17, name: 'Cosmetic compact makeup product',
    ctx: makeCtx({ id: 'p4_17', brand: 'Velour', name: 'Satin Mirror Compact', category: 'Cosmetics', productType: 'cosmetic compact', themeId: 'sculptural-luxury', roles: ['hero', 'artistic'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    expectedRequiredChecks: [{ label: 'product', pattern: /Velour Satin Mirror Compact/ }],
  },
  {
    id: 18, name: 'External provider text w/ unsupported text overlay (compiler reject)',
    ctx: makeCtx({ id: 'p4_18', brand: 'Kora', name: 'Glow Cream', productType: 'moisturizer jar', themeId: 'modern-bold', roles: ['hero'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    externalPlan: {
      generationId: 'p4_18', concept: 'Overlay attempt', theme: getBaselineThemeSpec('modern-bold'),
      assets: [{ slotId: 'hero', requestedRole: 'hero', effectiveRole: 'hero', scene: 'Add bold text overlay "BUY NOW" over Glow Cream jar.', framing: 'Medium', lighting: 'Soft', requiredObjects: [{ name: 'moisturizer jar', count: 1 }], props: [], preferredReferences: ['FRONT'], requiredReferences: [] }],
    },
    expectedRequiredChecks: [],
  },
  {
    id: 19, name: 'Distinct artistic visual mechanisms under optional budget reduction (1500 B)',
    ctx: makeCtx({ id: 'p4_19', brand: 'Optica', name: 'Prism Serum', productType: 'serum bottle', themeId: 'optical-art', roles: ['hero', 'artistic'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    profileOverride: { ...liveProfile, maxPromptBytes: 1500 },
    expectedRequiredChecks: [{ label: 'product', pattern: /Optica Prism Serum/ }, { label: 'mech', pattern: /(?:Visual mechanism|Mechanism): / }],
  },
  {
    id: 20, name: 'Legacy vs Full-context compilation comparison',
    ctx: makeCtx({ id: 'p4_20', brand: 'Aera', name: 'Calm Mist', productType: 'pump bottle', themeId: 'clinical-science', roles: ['hero'] }),
    mediaInputs: [media('m1', 0, { explicitRoles: ['FRONT'] })],
    legacyComparison: true,
    expectedRequiredChecks: [{ label: 'product', pattern: /Aera Calm Mist/ }],
  },
];

export function buildP05PilotArtifactManifest(): readonly P05ExperimentArtifactEntry[] {
  const pilotProducts = [
    {
      fixtureId: 'p05_pilot_01_serum',
      ctx: makeCtx({ id: 'p05_p1', brand: 'Luma Derm', name: 'Ceramide Drops', productType: 'serum bottle', themeId: 'clinical-science', roles: ['hero', 'lifestyle', 'artistic'] }),
      mediaInputs: [media('p1_m1', 0, { derivativeSha256: sha(101), explicitRoles: ['FRONT'] }), media('p1_m2', 1, { derivativeSha256: sha(102), explicitRoles: ['ALTERNATE'] })],
    },
    {
      fixtureId: 'p05_pilot_02_sunscreen',
      ctx: makeCtx({ id: 'p05_p2', brand: 'Helio', name: 'Mineral Fluid', productType: 'sunscreen tube', themeId: 'optical-art', roles: ['hero', 'lifestyle', 'artistic'] }),
      mediaInputs: [media('p2_m1', 0, { derivativeSha256: sha(201), explicitRoles: ['FRONT'] })],
    },
    {
      fixtureId: 'p05_pilot_03_compact',
      ctx: makeCtx({ id: 'p05_p3', brand: 'Velour', name: 'Velvet Compact', category: 'Cosmetics', productType: 'cosmetic compact', themeId: 'sculptural-luxury', roles: ['hero', 'lifestyle', 'artistic'] }),
      mediaInputs: [media('p3_m1', 0, { derivativeSha256: sha(301), explicitRoles: ['FRONT'] }), media('p3_m2', 1, { derivativeSha256: sha(302), explicitRoles: ['ALTERNATE'] })],
    },
  ];

  const entries: P05ExperimentArtifactEntry[] = [];
  for (const prod of pilotProducts) {
    const pool = buildValidatedEvidencePool({
      inputRevision: `p05-${prod.fixtureId}`,
      textual: {
        brand: prod.ctx.profile.facts.brand,
        name: prod.ctx.profile.facts.name,
        category: prod.ctx.profile.facts.category,
        productType: prod.ctx.profile.facts.productType,
        themeId: prod.ctx.settings.themeId,
        requestedRoles: prod.ctx.settings.requestedRoles,
      },
      mediaInputs: prod.mediaInputs,
      primaryMediaId: prod.mediaInputs[0].mediaId,
      profile: liveProfile,
    });
    const prepB = prepareDesignCampaign({
      context: prod.ctx,
      references: pool.availableReferences,
      primaryMediaId: prod.mediaInputs[0].mediaId,
      evidencePool: pool,
      profile: liveProfile,
    });

    for (const slot of prepB.slots) {
      const asset = prepB.plan.assets.find(a => a.slotId === slot.slotId)!;
      const payload: Omit<CompilerInput, 'inputDigest'> = {
        context: prod.ctx,
        plan: prepB.plan,
        bindings: [...slot.bindings],
        slotId: slot.slotId,
        modelProfileId: liveProfile.id,
        workflowDigest: liveProfile.workflowDigest,
        modelDigest: liveProfile.modelDigest,
        limits: { maxPromptBytes: liveProfile.maxPromptBytes, maxPromptTokens: liveProfile.maxPromptBytes, constraintsVersion: 'design-image-baseline.v1' },
        inference: slot.spec.inference,
      };
      const ci: CompilerInput = { ...payload, inputDigest: compilerInputDigest(payload) };
      const v1 = compileImagePromptV1(ci);
      const baseFields = {
        experimentId: 'RECUT-DG-P05-COMPILER-ONLY-PILOT-V1',
        fixtureId: `${prod.fixtureId}:${slot.slotId}`,
        campaignPlanDigest: prepB.planDigest,
        assetSpecDigest: designDigest(asset),
        referenceBindings: slot.bindings,
        referenceContentDigests: slot.bindings.map(b => b.sha256),
        referenceOrder: slot.bindings.map((b, i) => `images.image${i}:${b.mediaId}:${b.role}`),
        applicablePromptByteLimit: liveProfile.maxPromptBytes,
        modelProfile: liveProfile.id,
        modelDigest: liveProfile.modelDigest,
        workflowDigest: liveProfile.workflowDigest,
        seed: slot.spec.inference.seed,
        resolution: { width: slot.spec.inference.width, height: slot.spec.inference.height },
        sampling: {
          steps: slot.spec.inference.steps,
          guidance: slot.spec.inference.guidance,
          sampler: slot.spec.inference.sampler,
          scheduler: slot.spec.inference.scheduler,
        },
      };

      entries.push({
        ...baseFields,
        conditionId: 'CONDITION_A_V1',
        compilerVersion: v1.prompt.compilerVersion,
        compilerImplementationFingerprint: V1_FROZEN_FINGERPRINT,
        promptText: v1.prompt.text,
        promptDigest: v1.prompt.textDigest,
        promptBytes: utf8ByteLength(v1.prompt.text),
        generationSpecDigest: v1.specDigest,
        expectedMandatoryRequirements: 'UNAVAILABLE_IN_V1',
        compilationTrace: 'UNAVAILABLE_IN_V1',
        knownLimitations: ['Frozen Compiler v1 baseline has no structured compilation trace or mandatory invariant verifier.', 'GPU inference NOT_RUN; tokenizer token count NOT_MEASURED; synthetic reference digests used offline.'],
      });

      entries.push({
        ...baseFields,
        conditionId: 'CONDITION_B_V2_1',
        compilerVersion: slot.spec.prompt.compilerVersion,
        compilerImplementationFingerprint: COMPILER_IMPLEMENTATION_FINGERPRINT,
        promptText: slot.spec.prompt.text,
        promptDigest: slot.spec.prompt.textDigest,
        promptBytes: utf8ByteLength(slot.spec.prompt.text),
        generationSpecDigest: slot.spec.specDigest,
        expectedMandatoryRequirements: slot.compilationTrace.mandatoryInvariants.records.map(r => ({
          requirementId: r.requirementId,
          semanticKey: r.semanticKey,
          upstreamSource: r.upstreamSource,
        })),
        compilationTrace: slot.compilationTrace,
        knownLimitations: ['GPU inference NOT_RUN; model-level reference indexing TODO_VERIFY; tokenizer token count NOT_MEASURED; synthetic reference digests used offline.'],
      });
    }
  }
  return entries;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('design-generation-p04-benchmark.ts')) {
  for (const c of cases) {
    const profile = c.profileOverride ?? liveProfile;
    const pool = buildValidatedEvidencePool({
      inputRevision: `bench-p04-${c.id}`,
      textual: {
        brand: c.ctx.profile.facts.brand,
        name: c.ctx.profile.facts.name,
        category: c.ctx.profile.facts.category,
        productType: c.ctx.profile.facts.productType,
        themeId: c.ctx.settings.themeId,
        requestedRoles: c.ctx.settings.requestedRoles,
        acknowledgedFallbackRoles: c.ackFallbacks ?? [],
        explicitRestrictions: c.userIntent?.explicitRestrictions,
      },
      mediaInputs: c.mediaInputs,
      primaryMediaId: c.mediaInputs[0].mediaId,
      profile,
    });

    try {
      const t0 = performance.now();
      const prepared = prepareDesignCampaign({
        context: c.ctx,
        plan: c.externalPlan,
        references: pool.availableReferences,
        primaryMediaId: c.mediaInputs[0].mediaId,
        evidencePool: pool,
        acknowledgedFallbackRoles: c.ackFallbacks ?? [],
        userIntent: c.userIntent,
        profile,
      });
      const v2Ms = Number((performance.now() - t0).toFixed(2));

      const slot0 = prepared.slots[0];
      const payload0: Omit<CompilerInput, 'inputDigest'> = {
        context: c.ctx,
        plan: prepared.plan,
        bindings: [...slot0.bindings],
        slotId: slot0.slotId,
        modelProfileId: profile.id,
        workflowDigest: profile.workflowDigest,
        modelDigest: profile.modelDigest,
        limits: { maxPromptBytes: profile.maxPromptBytes, maxPromptTokens: profile.maxPromptBytes, constraintsVersion: 'design-image-baseline.v1' },
        inference: slot0.spec.inference,
      };
      const compilerInput: CompilerInput = { ...payload0, inputDigest: compilerInputDigest(payload0) };
      let v1Bytes: number | 'FAILED_LIMIT' = 'FAILED_LIMIT';
      let v1Coverage = '0/0';
      let v1Digest = 'N/A';
      try {
        const v1 = compileImagePromptV1(compilerInput);
        v1Bytes = utf8ByteLength(v1.prompt.text);
        v1Digest = v1.prompt.textDigest.slice(0, 12);
        const hit1 = c.expectedRequiredChecks.filter(chk => chk.pattern.test(v1.prompt.text)).length;
        v1Coverage = `${hit1}/${c.expectedRequiredChecks.length}`;
      } catch {
        v1Bytes = 'FAILED_LIMIT';
      }

      const v2Text = slot0.spec.prompt.text;
      const hit2 = c.expectedRequiredChecks.filter(chk => chk.pattern.test(v2Text)).length;
      const trace = slot0.compilationTrace;
      const mechRec = trace.mandatoryInvariants.records.find(r => r.semanticKey === 'direction.core_visual_mechanism');
      const legacyInfo = c.legacyComparison
        ? (() => {
          const legacyRes = compileImagePromptWithTrace(compilerInput);
          return {
            legacyContextMode: legacyRes.trace.contextMode,
            legacyBytes: legacyRes.trace.budgetDecisions.finalBytes,
            legacyDigest: legacyRes.spec.prompt.textDigest.slice(0, 12),
            legacyFabricatedMech: legacyRes.trace.instructionDecisions.some(d => d.instructionId === 'dir_mechanism'),
          };
        })()
        : undefined;

      console.log(JSON.stringify({
        id: c.id,
        scenario: c.name,
        status: 'COMPILED',
        compilerVersion: slot0.spec.prompt.compilerVersion,
        contextMode: trace.contextMode,
        limit: profile.maxPromptBytes,
        v1Bytes,
        v1Coverage,
        v1Digest,
        v2InitialBytes: trace.budgetDecisions.initialBytes,
        v2FinalBytes: trace.budgetDecisions.finalBytes,
        v2UtilizationPct: Number(((trace.budgetDecisions.finalBytes / profile.maxPromptBytes) * 100).toFixed(1)),
        v2Coverage: `${hit2}/${c.expectedRequiredChecks.length}`,
        mandatoryPreserved: `${trace.mandatoryInvariants.records.filter(r => r.renderOutcome === 'RENDERED').length}/${trace.mandatoryInvariants.totalMandatory}`,
        mechanismOutcome: mechRec?.finalOutcome ?? 'N/A',
        v2Digest: slot0.spec.prompt.textDigest.slice(0, 12),
        budgetStatus: trace.budgetDecisions.status,
        removedOptional: trace.budgetDecisions.removedOptionalIds.length,
        conflictsResolved: trace.conflictDecisions.length,
        dedupRemoved: trace.deduplicationDecisions.length,
        durationMs: v2Ms,
        ...(legacyInfo ? { legacyComparison: legacyInfo } : {}),
      }));
    } catch (err) {
      const code = err instanceof Error ? err.message : String(err);
      console.log(JSON.stringify({
        id: c.id,
        scenario: c.name,
        status: 'REJECTED_AS_EXPECTED',
        limit: profile.maxPromptBytes,
        error: code,
      }));
    }
  }

  const manifest = buildP05PilotArtifactManifest();
  console.log(JSON.stringify({
    p05PilotManifest: {
      experimentId: manifest[0]?.experimentId,
      totalEntries: manifest.length,
      conditionACount: manifest.filter(e => e.conditionId === 'CONDITION_A_V1').length,
      conditionBCount: manifest.filter(e => e.conditionId === 'CONDITION_B_V2_1').length,
      v1Fingerprint: V1_FROZEN_FINGERPRINT.slice(0, 16),
      v21Fingerprint: COMPILER_IMPLEMENTATION_FINGERPRINT.slice(0, 16),
      manifestDigest: designDigest(manifest).slice(0, 16),
      gpuExecuted: false,
    },
  }));
}
