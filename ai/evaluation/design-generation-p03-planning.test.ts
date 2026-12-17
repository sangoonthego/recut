import assert from 'node:assert/strict';
import { test } from 'node:test';
import fluxProfileDoc from '../design-worker/flux3-int8-convrot-profile.json';
import {
  planDiverseBaselineCampaign,
  type CampaignPlan,
  type CreativeContext,
  type RequestedRole,
} from '../src/design-generation/baseline-planner';
import { CANONICAL_THEME_IDS, getBaselineThemeSpec, type DesignThemeId } from '../src/design-generation/baseline-themes';
import { designDigest, validateDesign, type WorkerProfile } from '../src/design-generation/contract';
import {
  buildValidatedEvidencePool,
  evaluatePoolEligibility,
} from '../src/design-generation/evidence/evidence-pool';
import type { CampaignSelectedMediaInput } from '../src/design-generation/evidence/input-coverage';
import { validateCampaignPlan } from '../src/design-generation/planning/campaign-validator';
import {
  buildConceptCandidatesForRole,
  extractConceptFromAssetSpec,
} from '../src/design-generation/planning/creative-concept';
import { resolveCreativeIntent } from '../src/design-generation/planning/creative-intent';
import { evaluateCampaignDiversity } from '../src/design-generation/planning/diversity-evaluator';
import { repairCampaignPlan } from '../src/design-generation/planning/plan-repair';
import { prepareDesignCampaign } from '../src/design-generation/prepare-campaign';
import { getThemeVisualDna } from '../src/design-generation/theme-dna';

const liveProfile = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');

function sha(seed: number): string {
  return seed.toString(16).padStart(64, 'a');
}

function makeMedia(
  overrides: Partial<CampaignSelectedMediaInput> & { readonly mediaId: string; readonly inputOrder: number },
): CampaignSelectedMediaInput {
  const digest = overrides.derivativeSha256 ?? overrides.contentDigest ?? sha(overrides.inputOrder + 1);
  return {
    mediaId: overrides.mediaId,
    inputOrder: overrides.inputOrder,
    contentDigest: overrides.contentDigest === undefined ? digest : overrides.contentDigest,
    registered: overrides.registered ?? true,
    retrievalStatus: overrides.retrievalStatus ?? 'RETRIEVED',
    validationStatus: overrides.validationStatus ?? 'VALID',
    derivativeAssetId: overrides.derivativeAssetId ?? `drv_${overrides.mediaId}`,
    derivativeSha256: overrides.derivativeSha256 === undefined ? digest : overrides.derivativeSha256,
    sizeBytes: overrides.sizeBytes ?? 190_000,
    width: 1024,
    height: 1024,
    mimeType: 'image/png',
    quality: overrides.quality ?? 'USABLE',
    userConfirmedIdentity: overrides.userConfirmedIdentity ?? 'MATCH',
    explicitRoles: overrides.explicitRoles,
    backgroundComplexity: overrides.backgroundComplexity,
  };
}

function makeContext(options: {
  readonly generationId?: string;
  readonly brand?: string;
  readonly name?: string;
  readonly category?: 'Skincare' | 'Cosmetics';
  readonly productType?: string;
  readonly themeId?: DesignThemeId;
  readonly requestedRoles: readonly RequestedRole[];
  readonly visualFacts?: CreativeContext['visualFacts'];
}): CreativeContext {
  const generationId = options.generationId ?? 'gen_p03_test';
  const brand = options.brand ?? 'Vela Derm';
  const name = options.name ?? 'Barrier Relief Gel Cream';
  const settings: CreativeContext['settings'] = {
    themeId: options.themeId ?? 'clinical-science',
    requestedRoles: [...options.requestedRoles],
    includeContent: false,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
  };
  const digest = designDigest({ brand, name, settings });
  return {
    generationId,
    snapshotDigest: digest,
    profile: {
      id: `prof_${generationId}`,
      projectId: 'proj_p03',
      productId: 'prd_p03',
      version: 1,
      facts: {
        brand,
        name,
        category: options.category ?? 'Skincare',
        productType: options.productType ?? 'moisturizer jar',
        summary: `${brand} ${name} daily skincare care.`,
        benefits: ['soothes skin barrier'],
        usps: ['fragrance-free formula'],
        ingredients: [],
        claims: [],
        useCases: ['morning daily routine'],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'baseline',
        modelVersion: 'p03-synthetic-fixture',
        promptVersion: 'v1',
        configurationVersion: 'v1',
        inputDigest: digest,
        simulated: true,
        createdAt: '2026-12-17T00:00:00Z',
      },
      status: 'approved',
      confirmedAt: '2026-12-17T00:00:00Z',
    },
    visualProfileId: `vp_${generationId}`,
    visualFacts: options.visualFacts ?? [],
    approvedFacts: [],
    settings,
  };
}

test('DG-P03-INP-01 Flexible Input Count: supports 1, 2, 6, and 10-image inputs without mandatory multi-view requirements', () => {
  for (const count of [1, 2, 6, 10] as const) {
    const mediaInputs = Array.from({ length: count }, (_, idx) =>
      makeMedia({ mediaId: `m_${count}_${idx}`, inputOrder: idx, derivativeSha256: sha(count * 100 + idx) }),
    );
    const pool = buildValidatedEvidencePool({
      inputRevision: `rev-inp01-${count}`,
      textual: { brand: 'Nori', name: 'Calm Moisture Cream', category: 'Skincare', productType: 'moisturizer jar', themeId: 'clinical-science', requestedRoles: ['hero', 'lifestyle', 'artistic'] },
      mediaInputs,
      primaryMediaId: mediaInputs[0].mediaId,
      profile: liveProfile,
    });
    const prepared = prepareDesignCampaign({
      context: makeContext({ generationId: `gen_inp01_${count}`, requestedRoles: ['hero', 'lifestyle', 'artistic'] }),
      references: pool.availableReferences,
      primaryMediaId: mediaInputs[0].mediaId,
      evidencePool: pool,
      profile: liveProfile,
    });
    assert.equal(prepared.inputCoverage.summary.totalSelected, count);
    assert.equal(prepared.inputCoverage.summary.accounted, count);
    assert.equal(prepared.slots.length, 3);
    assert.equal(prepared.campaignValidation.valid, true);
  }
});

test('DG-P03-INP-02 Quality and Identity Policy: limited inputs remain usable while unusable and confirmed mismatch cannot condition', () => {
  const mediaInputs = [
    makeMedia({ mediaId: 'm_limited_ok', inputOrder: 0, quality: 'LIMITED', backgroundComplexity: 'COMPLEX' }),
    makeMedia({ mediaId: 'm_blurry_bad', inputOrder: 1, quality: 'UNUSABLE', explicitRoles: ['PACKAGING'] }),
    makeMedia({ mediaId: 'm_wrong_prod', inputOrder: 2, userConfirmedIdentity: 'MISMATCH', explicitRoles: ['TEXTURE'] }),
    makeMedia({ mediaId: 'm_unresolved', inputOrder: 3, userConfirmedIdentity: 'UNKNOWN', explicitRoles: ['ALTERNATE'] }),
  ];
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-inp02',
    textual: { brand: 'Nori', name: 'Soft Cleanser', category: 'Skincare', productType: 'cleanser tube', themeId: 'optical-art', requestedRoles: ['hero', 'artistic'] },
    mediaInputs,
    primaryMediaId: 'm_limited_ok',
    profile: liveProfile,
  });

  assert.deepEqual(pool.usableIdentityMediaIds, ['m_limited_ok']);
  assert.equal(pool.semanticEvidence.packaging.available, false);
  assert.equal(pool.semanticEvidence.texture.available, false);
  const prepared = prepareDesignCampaign({
    context: makeContext({ generationId: 'gen_inp02', themeId: 'optical-art', requestedRoles: ['hero', 'artistic'] }),
    references: pool.availableReferences,
    primaryMediaId: 'm_limited_ok',
    evidencePool: pool,
    profile: liveProfile,
  });
  assert.equal(prepared.slots.every(s => s.bindings.every(b => b.mediaId === 'm_limited_ok')), true);
  assert.equal(prepared.advisories.some(a => a.code === 'LIMITED_REFERENCE_QUALITY'), true);
});

test('DG-P03-INP-03 Complete Evidence Consideration: late-uploaded packaging and texture images at indices 8 and 9 of 10 drive planning and bindings', () => {
  const mediaInputs = Array.from({ length: 10 }, (_, idx) =>
    makeMedia({
      mediaId: `m_late_${idx}`,
      inputOrder: idx,
      derivativeSha256: sha(500 + idx),
      explicitRoles: idx === 0 ? ['FRONT'] : idx === 8 ? ['PACKAGING'] : idx === 9 ? ['TEXTURE'] : ['ALTERNATE'],
    }),
  );
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-inp03',
    textual: { brand: 'Aera', name: 'Peptide Fluid', category: 'Skincare', productType: 'pump bottle', themeId: 'clinical-science', requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'] },
    mediaInputs,
    primaryMediaId: 'm_late_0',
    profile: liveProfile,
  });
  const prepared = prepareDesignCampaign({
    context: makeContext({ generationId: 'gen_inp03', brand: 'Aera', name: 'Peptide Fluid', productType: 'pump bottle', requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'] }),
    references: pool.availableReferences,
    primaryMediaId: 'm_late_0',
    evidencePool: pool,
    profile: liveProfile,
  });
  assert.equal(prepared.slots.find(s => s.effectiveRole === 'packaging')!.bindings[1]?.mediaId, 'm_late_8');
  assert.equal(prepared.slots.find(s => s.effectiveRole === 'texture')!.bindings[1]?.mediaId, 'm_late_9');
  assert.equal(prepared.diversityReport.uniqueVisualMechanisms, 5);
});

test('DG-P03-INP-04 Contextual Evidence: verified texture, packaging, and applicator assets contribute without requiring a full FRONT packshot', () => {
  const mediaInputs = [
    makeMedia({ mediaId: 'm_primary_unclass', inputOrder: 0, explicitRoles: ['UNCLASSIFIED'] }),
    makeMedia({ mediaId: 'm_ctx_pkg', inputOrder: 1, explicitRoles: ['PACKAGING'] }),
    makeMedia({ mediaId: 'm_ctx_app', inputOrder: 2, explicitRoles: ['APPLICATOR'] }),
    makeMedia({ mediaId: 'm_ctx_tex', inputOrder: 3, explicitRoles: ['TEXTURE'] }),
  ];
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-inp04',
    textual: { brand: 'Luma', name: 'Silk Essence', category: 'Skincare', productType: 'serum bottle', themeId: 'abstract-liquid', requestedRoles: ['hero', 'packaging', 'artistic', 'texture'] },
    mediaInputs,
    primaryMediaId: 'm_primary_unclass',
    profile: liveProfile,
  });
  assert.equal(pool.semanticEvidence.frontView.available, false);
  assert.equal(pool.semanticEvidence.packaging.available, true);
  assert.equal(pool.semanticEvidence.applicatorDetail.available, true);
  assert.equal(pool.semanticEvidence.texture.available, true);

  const prepared = prepareDesignCampaign({
    context: makeContext({ generationId: 'gen_inp04', themeId: 'abstract-liquid', requestedRoles: ['hero', 'packaging', 'artistic', 'texture'] }),
    references: pool.availableReferences,
    primaryMediaId: 'm_primary_unclass',
    evidencePool: pool,
    profile: liveProfile,
  });
  assert.equal(prepared.slots.find(s => s.effectiveRole === 'packaging')!.bindings.some(b => b.mediaId === 'm_ctx_pkg'), true);
  assert.equal(prepared.slots.find(s => s.effectiveRole === 'artistic')!.bindings.some(b => b.mediaId === 'm_ctx_app'), true);
  assert.equal(prepared.slots.find(s => s.effectiveRole === 'texture')!.bindings.some(b => b.mediaId === 'm_ctx_tex'), true);
});

test('DG-P03-INTENT-01 Textual User Intent: explicit user requirements and restrictions shape selected concepts and prompts', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-intent01',
    textual: {
      brand: 'Kora',
      name: 'Botanical Essence',
      category: 'Skincare',
      productType: 'serum bottle',
      themeId: 'botanical-editorial',
      requestedRoles: ['hero', 'lifestyle', 'artistic'],
      explicitRestrictions: ['no water droplets', 'no botanicals'],
    },
    mediaInputs: [makeMedia({ mediaId: 'm_1', inputOrder: 0 })],
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });
  const prepared = prepareDesignCampaign({
    context: makeContext({ generationId: 'gen_intent01', themeId: 'botanical-editorial', requestedRoles: ['hero', 'lifestyle', 'artistic'] }),
    references: pool.availableReferences,
    primaryMediaId: 'm_1',
    evidencePool: pool,
    userIntent: {
      creativeRequirements: ['warm architectural travertine warmth'],
      explicitRestrictions: ['no water droplets', 'no botanicals'],
      preferredMechanisms: ['negative-space-composition'],
    },
    profile: liveProfile,
  });
  assert.equal(prepared.selectedConcepts[0].visualMechanism, 'negative-space-composition');
  assert.match(prepared.plan.assets[0].scene, /warm architectural travertine warmth/i);
  for (const asset of prepared.plan.assets) {
    assert.equal(/\b(?:foliage|water droplets?)\b/i.test(asset.scene), false);
  }
});

test('DG-P03-INTENT-02 Intentional Similarity: user-requested consistent scene is honored and not flagged as accidental duplication', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-intent02',
    textual: { brand: 'Sol', name: 'Daily SPF50', category: 'Skincare', productType: 'sunscreen tube', themeId: 'clinical-science', requestedRoles: ['hero', 'artistic'] },
    mediaInputs: [makeMedia({ mediaId: 'm_1', inputOrder: 0 })],
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });
  const prepared = prepareDesignCampaign({
    context: makeContext({ generationId: 'gen_intent02', productType: 'sunscreen tube', requestedRoles: ['hero', 'artistic'] }),
    references: pool.availableReferences,
    primaryMediaId: 'm_1',
    evidencePool: pool,
    userIntent: {
      intentionalConsistency: true,
      consistentEnvironmentCue: 'clean matte white pedestal under identical neutral studio lighting',
    },
    profile: liveProfile,
  });
  assert.equal(prepared.diversityReport.intentionalSimilarityApplied, true);
  assert.equal(prepared.campaignValidation.valid, true);
  assert.equal(prepared.campaignValidation.warnings.some(w => w.code === 'EXACT_DUPLICATE_CONCEPT' || w.code === 'NEAR_DUPLICATE_CONCEPT'), false);
  assert.equal(prepared.plan.assets.every(a => /clean matte white pedestal/i.test(a.scene)), true);
});

test('DG-P03-CON-01 Concept Candidate Diversity: candidate concepts for a role differ meaningfully across creative dimensions', () => {
  const theme = getThemeVisualDna('clinical-science');
  const ctx = makeContext({ requestedRoles: ['hero', 'artistic'] });
  const intent = resolveCreativeIntent({ context: ctx, theme, availableRoles: new Set(['FRONT']), acknowledgedFallbackRoles: [] });
  const heroCandidates = buildConceptCandidatesForRole({
    requestedRole: 'hero',
    effectiveRole: 'hero',
    subject: { objectNoun: 'moisturizer jar', displaySubject: 'moisturizer jar' },
    theme,
    intent,
    availableRoles: new Set(['FRONT']),
  });
  assert.equal(heroCandidates.length >= 2, true);
  const report = evaluateCampaignDiversity(heroCandidates);
  assert.equal(report.exactDuplicateCount, 0);
  assert.equal(report.uniqueEnvironments, heroCandidates.length);
  assert.equal(report.uniqueVisualMechanisms, heroCandidates.length);
});

test('DG-P03-CON-02 Product Generalization: 5 containers produce product-aware concepts without amber/serum/dropper leakage', () => {
  const containers = [
    { brand: 'Aera', name: 'Peptide Drops', productType: 'serum dropper bottle', category: 'Skincare' as const },
    { brand: 'Helio', name: 'Mineral UV Shield', productType: 'sunscreen tube', category: 'Skincare' as const },
    { brand: 'Nube', name: 'Ceramide Barrier Balm', productType: 'moisturizer jar', category: 'Skincare' as const },
    { brand: 'Tide', name: 'Gentle Gel Wash', productType: 'pump bottle', category: 'Skincare' as const },
    { brand: 'Velour', name: 'Silk Blur Powder', productType: 'cosmetic compact', category: 'Cosmetics' as const },
  ];
  for (const item of containers) {
    const pool = buildValidatedEvidencePool({
      inputRevision: `rev-con02-${item.brand}`,
      textual: { brand: item.brand, name: item.name, category: item.category, productType: item.productType, themeId: 'sculptural-luxury', requestedRoles: ['hero', 'lifestyle', 'artistic'] },
      mediaInputs: [makeMedia({ mediaId: `m_${item.brand}`, inputOrder: 0 })],
      primaryMediaId: `m_${item.brand}`,
      profile: liveProfile,
    });
    const prepared = prepareDesignCampaign({
      context: makeContext({ generationId: `gen_con02_${item.brand}`, ...item, themeId: 'sculptural-luxury', requestedRoles: ['hero', 'lifestyle', 'artistic'] }),
      references: pool.availableReferences,
      primaryMediaId: `m_${item.brand}`,
      evidencePool: pool,
      profile: liveProfile,
    });
    for (const asset of prepared.plan.assets) {
      assert.equal(/Good Molecules|amber|dropper cap|yellow carton/i.test(asset.scene), false);
    }
  }
});

test('DG-P03-CON-03 Evidence-compatible Concepts: unsupported packaging, texture, unseen rear geometry, and human hands are never invented', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-con03',
    textual: { brand: 'Mizu', name: 'Water Cream', category: 'Skincare', productType: 'moisturizer jar', themeId: 'clinical-science', requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'], acknowledgedFallbackRoles: ['packaging'] },
    mediaInputs: [makeMedia({ mediaId: 'm_only', inputOrder: 0 })],
    primaryMediaId: 'm_only',
    profile: liveProfile,
  });
  const prepared = prepareDesignCampaign({
    context: makeContext({ generationId: 'gen_con03', requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'] }),
    references: pool.availableReferences,
    primaryMediaId: 'm_only',
    evidencePool: pool,
    acknowledgedFallbackRoles: ['packaging'],
    profile: liveProfile,
  });
  const altHero = prepared.plan.assets[1];
  const lifestyle = prepared.plan.assets[2];
  assert.equal(altHero.effectiveRole, 'alternate-hero');
  assert.match(altHero.scene, /without added retail packaging/i);
  assert.match(lifestyle.scene, /hand-free with no hands or people/i);
  assert.equal(prepared.campaignValidation.evidenceConflicts.length, 0);
});

test('DG-P03-DIV-01 Exact Duplicate Detection: identical structured concepts across slots are detected', () => {
  const assetA = {
    slotId: 'hero', requestedRole: 'hero' as const, effectiveRole: 'hero' as const,
    scene: 'Photograph one jar upright, set in a clean frosted glass studio pedestal.',
    framing: 'Medium shot; Eye-level; Centered upright anchor',
    lighting: 'Even neutral cool studio lighting',
    requiredObjects: [{ name: 'jar', count: 1 }], props: ['frosted glass'],
    preferredReferences: ['FRONT' as const], requiredReferences: [],
  };
  const assetB = { ...assetA, slotId: 'artistic', requestedRole: 'artistic' as const, effectiveRole: 'artistic' as const };
  const report = evaluateCampaignDiversity([
    extractConceptFromAssetSpec(assetA, 'clinical-science'),
    extractConceptFromAssetSpec(assetB, 'clinical-science'),
  ]);
  assert.equal(report.exactDuplicateCount, 1);
  assert.deepEqual(report.exactDuplicatePairs, [['hero', 'artistic']]);
});

test('DG-P03-DIV-02 Near-duplicate Detection: renamed concepts or trivial wording tweaks are flagged as near-duplicates', () => {
  const assetA = {
    slotId: 'hero', requestedRole: 'hero' as const, effectiveRole: 'hero' as const,
    scene: 'Photograph one sunscreen tube upright, set in a crisp white architectural glass studio surface.',
    framing: 'Medium hero scale; Eye-level frontal angle; Centered upright focal anchor',
    lighting: 'Clean cool neutral studio daylight',
    requiredObjects: [{ name: 'sunscreen tube', count: 1 }], props: ['architectural glass'],
    preferredReferences: ['FRONT' as const], requiredReferences: [],
  };
  const assetB = {
    ...assetA,
    slotId: 'artistic',
    requestedRole: 'artistic' as const,
    effectiveRole: 'artistic' as const,
    scene: 'Photograph one sunscreen tube upright, set in a crisp white architectural glass studio surface.',
    lighting: 'Clean cool neutral studio daylight variation',
  };
  const report = evaluateCampaignDiversity([
    extractConceptFromAssetSpec(assetA, 'clinical-science'),
    extractConceptFromAssetSpec(assetB, 'clinical-science'),
  ]);
  assert.equal(report.nearDuplicatePairs.length, 1);
});

test('DG-P03-DIV-03 Campaign-level Selection: complementary concepts selected jointly across 5-role Clinical Science campaign', () => {
  const mediaInputs = [
    makeMedia({ mediaId: 'm_1', inputOrder: 0, explicitRoles: ['FRONT'] }),
    makeMedia({ mediaId: 'm_2', inputOrder: 1, explicitRoles: ['PACKAGING'] }),
    makeMedia({ mediaId: 'm_3', inputOrder: 2, explicitRoles: ['TEXTURE'] }),
  ];
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-div03',
    textual: { brand: 'LabOne', name: 'Ceramide Fluid', category: 'Skincare', productType: 'pump bottle', themeId: 'clinical-science', requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'] },
    mediaInputs,
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });
  const prepared = prepareDesignCampaign({
    context: makeContext({ generationId: 'gen_div03', themeId: 'clinical-science', requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'] }),
    references: pool.availableReferences,
    primaryMediaId: 'm_1',
    evidencePool: pool,
    profile: liveProfile,
  });
  const d = prepared.diversityReport;
  assert.equal(d.exactDuplicateCount, 0);
  assert.equal(d.nearDuplicatePairs.length, 0);
  assert.equal(d.uniqueEnvironments, 5);
  assert.equal(d.uniqueCompositions, 5);
  assert.equal(d.uniqueVisualMechanisms, 5);
  assert.equal(d.structuralDiversityScore > 0.7, true);
});

test('DG-P03-DIV-04 Theme Cohesion: diversity preserves canonical ThemeVisualDna and product identity precedence', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-div04',
    textual: { brand: 'Nori', name: 'Coral Cushion Compact', category: 'Cosmetics', productType: 'cosmetic compact', themeId: 'modern-bold', requestedRoles: ['hero', 'lifestyle', 'artistic'] },
    mediaInputs: [makeMedia({ mediaId: 'm_1', inputOrder: 0 })],
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });
  const prepared = prepareDesignCampaign({
    context: makeContext({
      generationId: 'gen_div04',
      brand: 'Nori',
      name: 'Coral Cushion Compact',
      category: 'Cosmetics',
      productType: 'cosmetic compact',
      themeId: 'modern-bold',
      requestedRoles: ['hero', 'lifestyle', 'artistic'],
      visualFacts: [{ factId: 'vf_c', field: 'colors', value: 'matte ivory shell with rose-gold rim' }],
    }),
    references: pool.availableReferences,
    primaryMediaId: 'm_1',
    evidencePool: pool,
    profile: liveProfile,
  });
  assert.equal(prepared.plan.theme.themeId, 'modern-bold');
  assert.equal(prepared.selectedConcepts.every(c => c.themeCompatibility.themeId === 'modern-bold'), true);
  assert.equal(prepared.slots.every(s => /matte ivory shell with rose-gold rim/.test(s.spec.prompt.text)), true);
});

test('DG-P03-DIV-05 Determinism: identical inputs produce byte-identical baseline planning, diversity, and preparation digests', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-div05',
    textual: { brand: 'Sol', name: 'Mineral SPF', category: 'Skincare', productType: 'sunscreen tube', themeId: 'optical-art', requestedRoles: ['hero', 'lifestyle', 'artistic'] },
    mediaInputs: [makeMedia({ mediaId: 'm_1', inputOrder: 0 })],
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });
  const ctx = makeContext({ generationId: 'gen_div05', themeId: 'optical-art', requestedRoles: ['hero', 'lifestyle', 'artistic'] });
  const a = prepareDesignCampaign({ context: ctx, references: pool.availableReferences, primaryMediaId: 'm_1', evidencePool: pool, profile: liveProfile });
  const b = prepareDesignCampaign({ context: ctx, references: pool.availableReferences, primaryMediaId: 'm_1', evidencePool: pool, profile: liveProfile });
  assert.deepEqual(a, b);
  assert.equal(a.preparationDigest, b.preparationDigest);
});

test('DG-P03-VAL-01 Contract and Role Validation: invalid fallback pairs and mismatched role counts fail closed', () => {
  const ctx = makeContext({ requestedRoles: ['hero', 'packaging'] });
  const theme = getThemeVisualDna('clinical-science');
  const intent = resolveCreativeIntent({ context: ctx, theme, availableRoles: new Set(['FRONT']), acknowledgedFallbackRoles: ['packaging'] });
  const elg = {
    digest: designDigest([{ requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' }, { requestedRole: 'packaging', effectiveRole: 'alternate-hero', status: 'FALLBACK', reason: 'MISSING_PACKAGING' }]),
    assignments: [
      { requestedRole: 'hero' as const, effectiveRole: 'hero' as const, status: 'ELIGIBLE' as const },
      { requestedRole: 'packaging' as const, effectiveRole: 'alternate-hero' as const, status: 'FALLBACK' as const, reason: 'MISSING_PACKAGING' as const },
    ],
  };
  const badPlan: CampaignPlan = {
    generationId: ctx.generationId,
    concept: 'Bad reduced plan',
    theme: getBaselineThemeSpec('clinical-science'),
    assets: [{
      slotId: 'hero', requestedRole: 'hero', effectiveRole: 'alternate-hero',
      scene: 'Single reduced shot', framing: 'Medium', lighting: 'Soft',
      requiredObjects: [{ name: 'jar', count: 1 }], props: [], preferredReferences: ['FRONT'], requiredReferences: [],
    }],
  };
  const result = validateCampaignPlan({ plan: badPlan, context: ctx, eligibility: elg, intent, planSource: 'EXTERNAL' });
  assert.equal(result.valid, false);
  assert.equal(result.hardFailures.some(f => f.code === 'INVALID_FALLBACK_ROLE'), true);
  assert.equal(result.hardFailures.some(f => f.code === 'REQUESTED_ROLE_MISMATCH'), true);
});

test('DG-P03-VAL-02 Evidence Validation: stale evidence, fabricated packaging, fabricated texture, and color override fail hard', () => {
  const mediaInputs = [makeMedia({ mediaId: 'm_1', inputOrder: 0 })];
  const stalePool = buildValidatedEvidencePool({
    inputRevision: 'rev-now',
    textual: { brand: 'Nori', name: 'Cream', category: 'Skincare', themeId: 'clinical-science', requestedRoles: ['hero', 'artistic'] },
    mediaInputs,
    primaryMediaId: 'm_1',
    externalObservations: { providerVersion: 'synthetic-vlm.v1', observedInputRevision: 'rev-old', imageObservations: [{ mediaId: 'm_1', roles: ['FRONT'], identityMatch: 'MATCH', quality: 'USABLE' }] },
    profile: liveProfile,
  });
  const ctx = makeContext({ generationId: 'gen_val02', requestedRoles: ['hero', 'artistic'] });
  const badExternalPlan: CampaignPlan = {
    generationId: ctx.generationId,
    concept: 'External plan with fabricated attributes',
    theme: getBaselineThemeSpec('clinical-science'),
    assets: [
      {
        slotId: 'hero', requestedRole: 'hero', effectiveRole: 'hero',
        scene: 'Recolored bottle beside outer carton and formula swatch.',
        framing: 'Medium shot', lighting: 'Cool light',
        requiredObjects: [{ name: 'Cream', count: 2 }], props: [], preferredReferences: ['FRONT'], requiredReferences: [],
      },
      {
        slotId: 'artistic', requestedRole: 'artistic', effectiveRole: 'artistic',
        scene: 'Product held in hand showing rear label.',
        framing: 'Close-up', lighting: 'Dramatic light',
        requiredObjects: [{ name: 'Cream', count: 1 }], props: [], preferredReferences: ['FRONT'], requiredReferences: [],
      },
    ],
  };
  const elg = evaluatePoolEligibility({ pool: stalePool, requestedRoles: ['hero', 'artistic'], profile: liveProfile });
  const intent = resolveCreativeIntent({ context: ctx, theme: getThemeVisualDna('clinical-science'), availableRoles: new Set(elg.availableRoles), acknowledgedFallbackRoles: [], evidencePool: stalePool, profile: liveProfile });
  const validation = validateCampaignPlan({ plan: badExternalPlan, context: ctx, eligibility: elg.eligibility, intent, planSource: 'EXTERNAL' });
  const codes = new Set(validation.hardFailures.map(f => f.code));
  assert.equal(codes.has('STALE_EVIDENCE_REJECTED'), true);
  assert.equal(codes.has('FABRICATED_PACKAGING'), true);
  assert.equal(codes.has('FABRICATED_TEXTURE'), true);
  assert.equal(codes.has('PRODUCT_IDENTITY_COLOR_OVERRIDE'), true);
  assert.equal(codes.has('UNREQUESTED_PRODUCT_DUPLICATION'), true);
  assert.equal(codes.has('UNSUPPORTED_HUMAN_INTERACTION'), true);
  assert.equal(codes.has('UNSUPPORTED_UNSEEN_GEOMETRY'), true);
});

test('DG-P03-VAL-03 User Intent Validation: contradictory hard user requirements fail closed', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-val03',
    textual: { brand: 'Nori', name: 'Cream', category: 'Skincare', themeId: 'clinical-science', requestedRoles: ['hero'] },
    mediaInputs: [makeMedia({ mediaId: 'm_1', inputOrder: 0, explicitRoles: ['FRONT', 'HUMAN_SCALE'] })],
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });
  assert.throws(
    () => prepareDesignCampaign({
      context: makeContext({ generationId: 'gen_val03', requestedRoles: ['hero'] }),
      references: pool.availableReferences,
      primaryMediaId: 'm_1',
      evidencePool: pool,
      userIntent: { creativeRequirements: ['model holding bottle in human hand'], explicitRestrictions: ['no hands'] },
      profile: liveProfile,
    }),
    /DESIGN_CAMPAIGN_VALIDATION_FAILED/,
  );
});

test('DG-P03-VAL-04 External LLM Plan Validation: invalid synthetic external plan is rejected by prepareDesignCampaign', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-val04',
    textual: { brand: 'Nori', name: 'Gel Cleanser', category: 'Skincare', themeId: 'clinical-science', requestedRoles: ['hero'] },
    mediaInputs: [makeMedia({ mediaId: 'm_1', inputOrder: 0 })],
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });
  const ctx = makeContext({ generationId: 'gen_val04', requestedRoles: ['hero'] });
  const invalidExternalPlan: CampaignPlan = {
    generationId: ctx.generationId,
    concept: 'Synthetic external LLM fixture fabricating carton without evidence',
    theme: getBaselineThemeSpec('clinical-science'),
    assets: [{
      slotId: 'ext_hero', requestedRole: 'hero', effectiveRole: 'hero',
      scene: 'Photograph Gel Cleanser beside its retail carton on glass tabletop.',
      framing: 'Medium shot', lighting: 'Neutral cool studio light',
      requiredObjects: [{ name: 'Gel Cleanser', count: 1 }], props: [], preferredReferences: ['FRONT'], requiredReferences: [],
    }],
  };
  assert.throws(
    () => prepareDesignCampaign({ context: ctx, plan: invalidExternalPlan, references: pool.availableReferences, primaryMediaId: 'm_1', evidencePool: pool, profile: liveProfile }),
    /DESIGN_CAMPAIGN_VALIDATION_FAILED/,
  );
});

test('DG-P03-REP-01 Safe Bounded Repair: duplicated external LLM concepts and restricted optional props are repaired and revalidated', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-rep01',
    textual: { brand: 'Nori', name: 'Serum', category: 'Skincare', productType: 'serum bottle', themeId: 'clinical-science', requestedRoles: ['hero', 'artistic'], explicitRestrictions: ['no water droplets'] },
    mediaInputs: [makeMedia({ mediaId: 'm_1', inputOrder: 0 })],
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });
  const ctx = makeContext({ generationId: 'gen_rep01', productType: 'serum bottle', requestedRoles: ['hero', 'artistic'] });
  const dupExternalPlan: CampaignPlan = {
    generationId: ctx.generationId,
    concept: 'Synthetic external LLM fixture with duplicate shots and restricted water droplets',
    theme: getBaselineThemeSpec('clinical-science'),
    assets: [
      {
        slotId: 'hero', requestedRole: 'hero', effectiveRole: 'hero',
        scene: 'Photograph one serum bottle upright, set in a frosted glass plinth with water droplets.',
        framing: 'Medium hero scale; Eye-level angle; Centered anchor',
        lighting: 'Cool neutral studio light',
        requiredObjects: [{ name: 'serum bottle', count: 1 }], props: ['water droplets'],
        preferredReferences: ['FRONT'], requiredReferences: [],
      },
      {
        slotId: 'artistic', requestedRole: 'artistic', effectiveRole: 'artistic',
        scene: 'Photograph one serum bottle upright, set in a frosted glass plinth with water droplets.',
        framing: 'Medium hero scale; Eye-level angle; Centered anchor',
        lighting: 'Cool neutral studio light',
        requiredObjects: [{ name: 'serum bottle', count: 1 }], props: ['water droplets'],
        preferredReferences: ['FRONT'], requiredReferences: [],
      },
    ],
  };

  const prepared = prepareDesignCampaign({
    context: ctx,
    plan: dupExternalPlan,
    references: pool.availableReferences,
    primaryMediaId: 'm_1',
    evidencePool: pool,
    userIntent: { explicitRestrictions: ['no water droplets'] },
    profile: liveProfile,
  });

  assert.equal(prepared.repairReport.repaired, true);
  assert.equal(prepared.repairReport.attemptsUsed <= 2, true);
  assert.equal(prepared.diversityReport.exactDuplicateCount, 0);
  assert.equal(prepared.campaignValidation.valid, true);
  assert.equal(prepared.plan.assets.every(a => !/water droplets/i.test(a.scene)), true);
});

test('DG-P03-REP-02 Non-repairable Failure: hard evidence failures are never silently repaired', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-rep02',
    textual: { brand: 'Nori', name: 'Cream', category: 'Skincare', themeId: 'clinical-science', requestedRoles: ['hero'] },
    mediaInputs: [makeMedia({ mediaId: 'm_1', inputOrder: 0 })],
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });
  const ctx = makeContext({ generationId: 'gen_rep02', requestedRoles: ['hero'] });
  const elg = evaluatePoolEligibility({ pool, requestedRoles: ['hero'], profile: liveProfile });
  const intent = resolveCreativeIntent({ context: ctx, theme: getThemeVisualDna('clinical-science'), availableRoles: new Set(elg.availableRoles), acknowledgedFallbackRoles: [], evidencePool: pool, profile: liveProfile });
  const badPlan: CampaignPlan = {
    generationId: ctx.generationId,
    concept: 'Fabricated swatch',
    theme: getBaselineThemeSpec('clinical-science'),
    assets: [{
      slotId: 'hero', requestedRole: 'hero', effectiveRole: 'hero',
      scene: 'Photograph Cream beside a thick cream smear formula swatch.',
      framing: 'Close-up', lighting: 'Soft studio light',
      requiredObjects: [{ name: 'Cream', count: 1 }], props: [], preferredReferences: ['FRONT'], requiredReferences: [],
    }],
  };
  const repairResult = repairCampaignPlan({
    plan: badPlan, context: ctx, eligibility: elg.eligibility, intent, theme: getThemeVisualDna('clinical-science'), availableRoles: new Set(elg.availableRoles), planSource: 'EXTERNAL',
  });
  assert.equal(repairResult.repaired, false);
  assert.equal(repairResult.attemptsUsed, 0);
  assert.equal(repairResult.finalValidation.valid, false);
  assert.equal(repairResult.finalValidation.hardFailures.some(f => f.code === 'FABRICATED_TEXTURE'), true);
});

test('DG-P03-REG-01 P01 Regression: all six canonical themes produce distinct cohesive campaigns through P03 planner', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-reg01',
    textual: { brand: 'Luma', name: 'Barrier Serum', category: 'Skincare', productType: 'serum bottle', themeId: 'clinical-science', requestedRoles: ['hero', 'lifestyle', 'artistic'] },
    mediaInputs: [makeMedia({ mediaId: 'm_1', inputOrder: 0 })],
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });
  const digests = new Set<string>();
  for (const themeId of CANONICAL_THEME_IDS) {
    const prepared = prepareDesignCampaign({
      context: makeContext({ generationId: `gen_reg01_${themeId}`, themeId, requestedRoles: ['hero', 'lifestyle', 'artistic'] }),
      references: pool.availableReferences,
      primaryMediaId: 'm_1',
      evidencePool: pool,
      profile: liveProfile,
    });
    assert.equal(prepared.campaignValidation.valid, true);
    assert.equal(prepared.diversityReport.uniqueEnvironments, 3);
    assert.equal(prepared.diversityReport.uniqueVisualMechanisms, 3);
    digests.add(prepared.slots[0].spec.prompt.textDigest);
  }
  assert.equal(digests.size, 6);
});

test('DG-P03-REG-02 P02 Regression: input coverage, duplicate exclusion, and selection traces survive P03 planning', () => {
  const mediaInputs = [
    makeMedia({ mediaId: 'm_1', inputOrder: 0, derivativeSha256: sha(1), explicitRoles: ['FRONT'] }),
    makeMedia({ mediaId: 'm_1_dup', inputOrder: 1, derivativeSha256: sha(1), explicitRoles: ['FRONT'] }),
    makeMedia({ mediaId: 'm_pkg', inputOrder: 2, derivativeSha256: sha(2), explicitRoles: ['PACKAGING'] }),
  ];
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-reg02',
    textual: { brand: 'Sol', name: 'Sun Fluid', category: 'Skincare', productType: 'sunscreen tube', themeId: 'optical-art', requestedRoles: ['hero', 'packaging'] },
    mediaInputs,
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });
  const prepared = prepareDesignCampaign({
    context: makeContext({ generationId: 'gen_reg02', themeId: 'optical-art', requestedRoles: ['hero', 'packaging'] }),
    references: pool.availableReferences,
    primaryMediaId: 'm_1',
    evidencePool: pool,
    profile: liveProfile,
  });
  assert.equal(prepared.inputCoverage.summary.duplicateContentCount, 1);
  assert.equal(prepared.slots[1].selectionTrace.excludedCandidates.some(e => e.mediaId === 'm_1_dup' && e.reasons.includes('DUPLICATE_CONTENT')), true);
  assert.deepEqual(prepared.slots[1].bindings.map(b => b.mediaId), ['m_1', 'm_pkg']);
});

test('DG-P03-REG-03 Worker Compatibility & I1 Handoff Fixture: prepared specs honor Worker profile limits and schema digests', () => {
  const mediaInputs = [
    makeMedia({ mediaId: 'm_1', inputOrder: 0, explicitRoles: ['FRONT'] }),
    makeMedia({ mediaId: 'm_2', inputOrder: 1, explicitRoles: ['ALTERNATE'] }),
    makeMedia({ mediaId: 'm_3', inputOrder: 2, explicitRoles: ['PACKAGING'] }),
  ];
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-i1-handoff',
    textual: { brand: 'Ciel', name: 'Hydro Cream', category: 'Skincare', productType: 'moisturizer jar', themeId: 'botanical-editorial', requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'] },
    mediaInputs,
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });
  const ctx = makeContext({ generationId: 'gen_i1_handoff', brand: 'Ciel', name: 'Hydro Cream', productType: 'moisturizer jar', themeId: 'botanical-editorial', requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'] });
  const elg = evaluatePoolEligibility({ pool, requestedRoles: ctx.settings.requestedRoles, profile: liveProfile });
  const bundle = planDiverseBaselineCampaign({ context: ctx, eligibility: elg, acknowledgedFallbackRoles: [], evidencePool: pool, profile: liveProfile });
  assert.equal(bundle.diversityReport.uniqueVisualMechanisms, 4);

  const prepared = prepareDesignCampaign({ context: ctx, references: pool.availableReferences, primaryMediaId: 'm_1', evidencePool: pool, profile: liveProfile });
  for (const slot of prepared.slots) {
    assert.equal(slot.spec.modelProfileId, 'flux3-klein-int8-convrot-s2-4');
    assert.equal(slot.bindings.length <= liveProfile.maxReferences, true);
    assert.equal(Buffer.byteLength(slot.spec.prompt.text, 'utf8') <= liveProfile.maxPromptBytes, true);
    const { specDigest, ...rest } = slot.spec;
    assert.equal(designDigest(rest), specDigest);
  }
});
