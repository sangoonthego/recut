import assert from 'node:assert/strict';
import { test } from 'node:test';
import fluxProfileDoc from '../design-worker/flux3-int8-convrot-profile.json';
import {
  buildBaselineCampaignPlan,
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
import {
  type CampaignSelectedMediaInput,
} from '../src/design-generation/evidence/input-coverage';
import {
  buildHonestBaselineUnderstanding,
  computeInputEvidenceDigest,
} from '../src/design-generation/evidence/product-understanding';
import {
  ingestExternalVisualObservations,
  type ExternalVisualObservationInput,
} from '../src/design-generation/evidence/provider-observation-normalizer';
import { prepareDesignCampaign } from '../src/design-generation/prepare-campaign';
import { selectReferencesWithTrace } from '../src/design-generation/references';
import { getThemeVisualDna } from '../src/design-generation/theme-dna';

const liveProfile = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');

function sha(hexChar: string): string {
  return hexChar.repeat(64);
}

function makeMedia(
  overrides: Partial<CampaignSelectedMediaInput> & { readonly mediaId: string; readonly inputOrder: number },
): CampaignSelectedMediaInput {
  const digest = overrides.derivativeSha256 ?? overrides.contentDigest ?? sha(((overrides.inputOrder % 9) + 1).toString(16));
  return {
    mediaId: overrides.mediaId,
    inputOrder: overrides.inputOrder,
    contentDigest: overrides.contentDigest === undefined ? digest : overrides.contentDigest,
    registered: overrides.registered ?? true,
    retrievalStatus: overrides.retrievalStatus ?? 'RETRIEVED',
    validationStatus: overrides.validationStatus ?? 'VALID',
    derivativeAssetId: overrides.derivativeAssetId ?? `drv_${overrides.mediaId}`,
    derivativeSha256: overrides.derivativeSha256 === undefined ? digest : overrides.derivativeSha256,
    sizeBytes: overrides.sizeBytes ?? 180_000,
    width: overrides.width ?? 1024,
    height: overrides.height ?? 1024,
    mimeType: overrides.mimeType ?? 'image/png',
    quality: overrides.quality ?? 'USABLE',
    userConfirmedIdentity: overrides.userConfirmedIdentity,
    explicitRoles: overrides.explicitRoles,
    backgroundComplexity: overrides.backgroundComplexity,
    exclusionReasons: overrides.exclusionReasons,
  };
}

function makeContext(options: {
  readonly generationId?: string;
  readonly brand?: string;
  readonly name?: string;
  readonly category?: 'Skincare' | 'Cosmetics';
  readonly productType?: string;
  readonly summary?: string;
  readonly themeId?: DesignThemeId;
  readonly requestedRoles: readonly RequestedRole[];
  readonly visualFacts?: CreativeContext['visualFacts'];
}): CreativeContext {
  const generationId = options.generationId ?? 'gen_p02_test';
  const brand = options.brand ?? 'Aurelia Derm';
  const name = options.name ?? 'Mineral UV Shield Fluid';
  const settings: CreativeContext['settings'] = {
    themeId: options.themeId ?? 'clinical-science',
    requestedRoles: [...options.requestedRoles],
    includeContent: true,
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
      projectId: 'proj_p02',
      productId: 'prd_p02',
      version: 1,
      facts: {
        brand,
        name,
        category: options.category ?? 'Skincare',
        productType: options.productType ?? 'sunscreen tube',
        summary: options.summary ?? `${brand} ${name} lightweight mineral SPF 50 daily protection.`,
        benefits: ['broad-spectrum daily UV care'],
        usps: ['non-greasy finish'],
        ingredients: [],
        claims: [],
        useCases: [],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'baseline',
        modelVersion: 'p02-synthetic-fixture',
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

test('DG-P02-COV-01 Complete Input Accounting: every selected media ID has an explicit ledger entry without silent omission', () => {
  const mediaInputs: CampaignSelectedMediaInput[] = [
    makeMedia({ mediaId: 'm_01_primary', inputOrder: 0, derivativeSha256: sha('1'), userConfirmedIdentity: 'MATCH' }),
    makeMedia({ mediaId: 'm_02_dup', inputOrder: 1, derivativeSha256: sha('1'), userConfirmedIdentity: 'MATCH' }),
    makeMedia({ mediaId: 'm_03_missing', inputOrder: 2, retrievalStatus: 'MISSING', validationStatus: 'UNVALIDATED', derivativeAssetId: undefined, derivativeSha256: undefined, sizeBytes: undefined }),
    makeMedia({ mediaId: 'm_04_invalid', inputOrder: 3, validationStatus: 'INVALID', quality: 'UNUSABLE' }),
    makeMedia({ mediaId: 'm_05_mismatch', inputOrder: 4, derivativeSha256: sha('5'), userConfirmedIdentity: 'MISMATCH' }),
    makeMedia({ mediaId: 'm_06_oversize', inputOrder: 5, derivativeSha256: sha('6'), sizeBytes: 3_000_000, userConfirmedIdentity: 'MATCH' }),
  ];

  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-cov-01',
    textual: {
      brand: 'Solara',
      name: 'Aqua Gel Sunscreen Tube',
      category: 'Skincare',
      productType: 'sunscreen tube',
      themeId: 'clinical-science',
      requestedRoles: ['hero', 'lifestyle', 'artistic'],
    },
    mediaInputs,
    primaryMediaId: 'm_01_primary',
    profile: liveProfile,
  });

  assert.equal(pool.coverageLedger.summary.totalSelected, 6);
  assert.equal(pool.coverageLedger.summary.accounted, 6);
  assert.deepEqual(
    pool.coverageLedger.entries.map(e => e.mediaId),
    mediaInputs.map(m => m.mediaId),
  );

  const byId = new Map(pool.coverageLedger.entries.map(e => [e.mediaId, e]));
  assert.equal(byId.get('m_02_dup')!.duplicateOfMediaId, 'm_01_primary');
  assert.ok(byId.get('m_02_dup')!.exclusionReasons.includes('DUPLICATE_CONTENT'));
  assert.ok(byId.get('m_03_missing')!.exclusionReasons.includes('NOT_RETRIEVED'));
  assert.ok(byId.get('m_04_invalid')!.exclusionReasons.includes('INVALID_MEDIA'));
  assert.ok(byId.get('m_05_mismatch')!.exclusionReasons.includes('IDENTITY_MISMATCH'));
  assert.ok(byId.get('m_06_oversize')!.exclusionReasons.includes('EXCEEDS_MAX_REFERENCE_BYTES'));
  assert.equal(pool.coverageLedger.summary.duplicateContentCount, 1);
});

test('DG-P02-COV-02 Lifecycle Honesty: uploaded, retrieved, validated, analyzed, confirmed, and bound states remain distinct', () => {
  const mediaInputs: CampaignSelectedMediaInput[] = [
    makeMedia({ mediaId: 'm_primary', inputOrder: 0, derivativeSha256: sha('a'), userConfirmedIdentity: 'MATCH' }),
    makeMedia({ mediaId: 'm_secondary_unconfirmed', inputOrder: 1, derivativeSha256: sha('b') }),
    makeMedia({ mediaId: 'm_not_retrieved', inputOrder: 2, retrievalStatus: 'FAILED', validationStatus: 'UNVALIDATED', derivativeAssetId: undefined, derivativeSha256: undefined, sizeBytes: undefined }),
  ];

  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-cov-02',
    textual: {
      brand: 'Nori Beauty',
      name: 'Cloud Barrier Cream Jar',
      category: 'Skincare',
      productType: 'moisturizer jar',
      themeId: 'sculptural-luxury',
      requestedRoles: ['hero', 'artistic'],
    },
    mediaInputs,
    primaryMediaId: 'm_primary',
    profile: liveProfile,
  });

  const ctx = makeContext({
    generationId: 'gen_cov_02',
    brand: 'Nori Beauty',
    name: 'Cloud Barrier Cream Jar',
    productType: 'moisturizer jar',
    themeId: 'sculptural-luxury',
    requestedRoles: ['hero', 'artistic'],
  });
  const prepared = prepareDesignCampaign({
    context: ctx,
    references: pool.availableReferences,
    primaryMediaId: pool.primaryMediaId,
    evidencePool: pool,
    profile: liveProfile,
  });

  const s = prepared.inputCoverage.summary;
  assert.equal(s.totalSelected, 3);
  assert.equal(s.accounted, 3);
  assert.equal(s.retrieved, 2);
  assert.equal(s.technicallyValidated, 2);
  assert.equal(s.visuallyAnalyzed, 0); // Baseline never fakes visual analysis!
  assert.equal(s.identityConfirmed, 1); // Secondary was not auto-promoted!
  assert.equal(s.eligibleReferenceCount, 1);
  assert.equal(s.boundReferenceCount, 1);

  const byId = new Map(prepared.inputCoverage.entries.map(e => [e.mediaId, e]));
  assert.equal(byId.get('m_primary')!.analysisStatus, 'NOT_ANALYZED');
  assert.equal(byId.get('m_primary')!.identityStatus, 'CONFIRMED_MATCH');
  assert.equal(byId.get('m_primary')!.selectedBindings.length, 2);
  assert.equal(byId.get('m_secondary_unconfirmed')!.retrievalStatus, 'RETRIEVED');
  assert.equal(byId.get('m_secondary_unconfirmed')!.validationStatus, 'VALID');
  assert.equal(byId.get('m_secondary_unconfirmed')!.identityStatus, 'UNRESOLVED');
  assert.equal(byId.get('m_secondary_unconfirmed')!.selectedBindings.length, 0);
});

test('DG-P02-COV-03 Textual Input Preservation: user-provided facts, theme, roles, fallbacks, and restrictions survive preparation', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-cov-03',
    textual: {
      brand: 'Kora Botanica',
      name: 'Velvet Rose Compact',
      category: 'Cosmetics',
      productType: 'cosmetic compact',
      description: 'Pressed mineral compact in refillable mirror case.',
      confirmedVisualFactFields: ['container', 'colors'],
      themeId: 'modern-bold',
      requestedRoles: ['hero', 'packaging', 'artistic'],
      acknowledgedFallbackRoles: ['packaging'],
      includeContent: true,
      locale: 'vi-VN',
      platform: 'tiktok',
      objective: 'conversion',
      explicitRestrictions: ['no water droplets', 'no hands'],
    },
    mediaInputs: [
      makeMedia({ mediaId: 'm_compact', inputOrder: 0, derivativeSha256: sha('c'), userConfirmedIdentity: 'MATCH' }),
    ],
    primaryMediaId: 'm_compact',
    profile: liveProfile,
  });

  const ctx = makeContext({
    generationId: 'gen_cov_03',
    brand: 'Kora Botanica',
    name: 'Velvet Rose Compact',
    category: 'Cosmetics',
    productType: 'cosmetic compact',
    summary: 'Pressed mineral compact in refillable mirror case.',
    themeId: 'modern-bold',
    requestedRoles: ['hero', 'packaging', 'artistic'],
    visualFacts: [
      { factId: 'vf_container', field: 'container', value: 'Blush-pink square mirror compact' },
      { factId: 'vf_colors', field: 'colors', value: 'soft blush pink and satin silver' },
    ],
  });

  const prepared = prepareDesignCampaign({
    context: ctx,
    references: pool.availableReferences,
    primaryMediaId: pool.primaryMediaId,
    evidencePool: pool,
    acknowledgedFallbackRoles: ['packaging'],
    profile: liveProfile,
  });

  const t = prepared.inputCoverage.textual;
  assert.equal(t.brand, 'Kora Botanica');
  assert.equal(t.name, 'Velvet Rose Compact');
  assert.equal(t.category, 'Cosmetics');
  assert.equal(t.productType, 'cosmetic compact');
  assert.equal(t.descriptionPresent, true);
  assert.deepEqual(t.confirmedVisualFactFields, ['colors', 'container']);
  assert.equal(t.themeId, 'modern-bold');
  assert.deepEqual(t.requestedRoles, ['hero', 'packaging', 'artistic']);
  assert.deepEqual(t.acknowledgedFallbackRoles, ['packaging']);
  assert.equal(t.platform, 'tiktok');
  assert.equal(t.objective, 'conversion');
  assert.deepEqual(t.explicitRestrictions, ['no water droplets', 'no hands']);
  assert.match(prepared.slots[0].spec.prompt.text, /Kora Botanica Velvet Rose Compact/);
  assert.match(prepared.slots[0].spec.prompt.text, /Blush-pink square mirror compact/);
});

test('DG-P02-EVD-01 Honest Baseline: zero hardcoded brand, container, color, or fabricated semantic facts', () => {
  const baseline = buildHonestBaselineUnderstanding({
    inputRevision: 'rev-evd-01',
    productIdentity: {
      brand: 'Nordic Dew',
      name: 'Cica Calming Gel Cleanser',
      category: 'Skincare',
      productType: 'pump bottle',
    },
    mediaInputs: [
      makeMedia({ mediaId: 'm_pump', inputOrder: 0, derivativeSha256: sha('1'), userConfirmedIdentity: 'MATCH' }),
    ],
    primaryMediaId: 'm_pump',
  });

  assert.equal(baseline.mode, 'HONEST_BASELINE');
  assert.equal(baseline.factRecords.length, 0);
  const serialized = JSON.stringify({
    facts: baseline.factRecords,
    obs: [...baseline.referenceObservations.values()],
  });
  for (const forbidden of ['Good Molecules', 'amber', 'hổ phách', 'dropper', 'nhỏ giọt', 'yellow', 'serum', 'carton']) {
    assert.equal(serialized.toLowerCase().includes(forbidden.toLowerCase()), false, `Found fabricated token: ${forbidden}`);
  }
});

test('DG-P02-EVD-02 Identity Safety: confirmed mismatches are excluded and unknown identity is never silently promoted', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-evd-02',
    textual: {
      brand: 'Vela Lab',
      name: 'Daily Ceramide Lotion',
      category: 'Skincare',
      productType: 'pump bottle',
      themeId: 'optical-art',
      requestedRoles: ['hero', 'artistic'],
    },
    mediaInputs: [
      makeMedia({ mediaId: 'm_ok', inputOrder: 0, derivativeSha256: sha('1'), userConfirmedIdentity: 'MATCH' }),
      makeMedia({ mediaId: 'm_wrong_product', inputOrder: 1, derivativeSha256: sha('2'), userConfirmedIdentity: 'MISMATCH', explicitRoles: ['PACKAGING'] }),
      makeMedia({ mediaId: 'm_unknown_secondary', inputOrder: 2, derivativeSha256: sha('3'), explicitRoles: ['TEXTURE'] }),
    ],
    primaryMediaId: 'm_ok',
    profile: liveProfile,
  });

  assert.deepEqual(pool.usableIdentityMediaIds, ['m_ok']);
  assert.equal(pool.semanticEvidence.packaging.available, false);
  assert.equal(pool.semanticEvidence.texture.available, false);

  const eligibility = evaluatePoolEligibility({
    pool,
    requestedRoles: ['hero', 'packaging', 'texture'],
    profile: liveProfile,
  });
  const byRole = new Map(eligibility.eligibility.assignments.map(a => [a.requestedRole, a]));
  assert.equal(byRole.get('hero')!.status, 'ELIGIBLE');
  assert.equal(byRole.get('packaging')!.status, 'FALLBACK');
  const textureAssignment = byRole.get('texture')!;
  assert.equal(textureAssignment.status, 'INELIGIBLE');
  assert.equal(textureAssignment.status === 'INELIGIBLE' ? textureAssignment.reason : null, 'MISSING_TEXTURE');
});

test('DG-P02-EVD-03 Semantic Evidence Safety: primary selection does not imply FRONT and product presence does not imply packaging or texture', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-evd-03',
    textual: {
      brand: 'Mizu Care',
      name: 'Hydra Sleeping Mask',
      category: 'Skincare',
      productType: 'moisturizer jar',
      themeId: 'abstract-liquid',
      requestedRoles: ['hero', 'packaging', 'texture'],
    },
    mediaInputs: [
      makeMedia({ mediaId: 'm_primary_only', inputOrder: 0, derivativeSha256: sha('9'), userConfirmedIdentity: 'MATCH' }),
    ],
    primaryMediaId: 'm_primary_only',
    profile: liveProfile,
  });

  const primaryObs = pool.understanding.referenceObservations.get('m_primary_only')!;
  assert.deepEqual(primaryObs.roles, ['UNCLASSIFIED']);
  assert.equal(pool.semanticEvidence.productAppearance.available, true);
  assert.equal(pool.semanticEvidence.frontView.available, false);
  assert.equal(pool.semanticEvidence.packaging.available, false);
  assert.equal(pool.semanticEvidence.texture.available, false);
  assert.equal(pool.semanticEvidence.humanScale.available, false);
  assert.equal(pool.semanticEvidence.alternateView.available, false);
  assert.equal(pool.semanticEvidence.applicatorDetail.available, false);
});

test('DG-P02-EVD-04 Provider Fixture Compatibility: structured external VLM fixtures are accepted and validated vendor-neutrally', () => {
  const mediaInputs: CampaignSelectedMediaInput[] = [
    makeMedia({ mediaId: 'm_1', inputOrder: 0, derivativeSha256: sha('1') }),
    makeMedia({ mediaId: 'm_2', inputOrder: 1, derivativeSha256: sha('2') }),
    makeMedia({ mediaId: 'm_3', inputOrder: 2, derivativeSha256: sha('3') }),
  ];

  // Clearly labeled synthetic external VLM fixture (no real VLM call)
  const syntheticVlmFixture: ExternalVisualObservationInput = {
    providerVersion: 'synthetic-vlm-fixture.v1',
    observedInputRevision: 'rev-vlm-04',
    imageObservations: [
      { mediaId: 'm_3', contentDigest: sha('3'), roles: ['TEXTURE'], identityMatch: 'MATCH', quality: 'USABLE', evidenceNote: 'Synthetic fixture: cream swatch visible' },
      { mediaId: 'm_1', contentDigest: sha('1'), roles: ['FRONT'], identityMatch: 'MATCH', quality: 'USABLE', evidenceNote: 'Synthetic fixture: front tube label visible' },
      { mediaId: 'm_2', contentDigest: sha('2'), roles: ['PACKAGING'], identityMatch: 'MATCH', quality: 'USABLE', evidenceNote: 'Synthetic fixture: white outer carton visible' },
    ],
    factObservations: [
      { factId: 'vlm_f1', field: 'container', value: 'Matte white squeeze tube with silver cap', evidenceMediaIds: ['m_1'], origin: 'OBSERVED' },
    ],
  };

  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-vlm-04',
    textual: {
      brand: 'Sora Derm',
      name: 'Barrier Mineral SPF50',
      category: 'Skincare',
      productType: 'sunscreen tube',
      themeId: 'clinical-science',
      requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
    },
    mediaInputs,
    primaryMediaId: 'm_1',
    externalObservations: syntheticVlmFixture,
    profile: liveProfile,
  });

  assert.equal(pool.understanding.mode, 'EXTERNAL_PROVIDER_MERGED');
  assert.equal(pool.staleEvidenceRejected, false);
  assert.equal(pool.coverageLedger.summary.visuallyAnalyzed, 3);
  assert.equal(pool.semanticEvidence.frontView.available, true);
  assert.equal(pool.semanticEvidence.packaging.available, true);
  assert.equal(pool.semanticEvidence.texture.available, true);
  assert.deepEqual(pool.semanticEvidence.texture.evidenceMediaIds, ['m_3']);
  assert.equal(pool.factRecords.some(f => f.provenance === 'PROVIDER_OBSERVED' && f.field === 'container'), true);
});

test('DG-P02-EVD-05 Partial and Stale Evidence: reordered, partial, conflicting, unknown-media, and obsolete observations handled explicitly', () => {
  const mediaInputs: CampaignSelectedMediaInput[] = [
    makeMedia({ mediaId: 'm_a', inputOrder: 0, derivativeSha256: sha('a'), userConfirmedIdentity: 'MATCH' }),
    makeMedia({ mediaId: 'm_b', inputOrder: 1, derivativeSha256: sha('b'), userConfirmedIdentity: 'MATCH' }),
  ];
  const baseInput = {
    inputRevision: 'rev-current',
    productIdentity: { brand: 'Cleo', name: 'Soft Cleanser', category: 'Skincare', productType: 'cleanser tube' },
    mediaInputs,
    primaryMediaId: 'm_a',
    userFacts: [{ factId: 'uf_color', field: 'colors', value: 'pastel sage green tube', confirmedByUser: true, evidenceMediaIds: ['m_a'] }],
  };
  const baseline = buildHonestBaselineUnderstanding(baseInput);

  // 1) Partial + conflicting + unknown mediaId (valid revision)
  const partialMerged = ingestExternalVisualObservations(baseline, mediaInputs, {
    providerVersion: 'synthetic-vlm-fixture.v1',
    observedInputRevision: 'rev-current',
    observedInputDigest: baseline.inputDigest,
    partial: true,
    imageObservations: [
      { mediaId: 'm_b', contentDigest: sha('b'), roles: ['PACKAGING'], identityMatch: 'MATCH', quality: 'USABLE' },
      { mediaId: 'm_ghost', contentDigest: sha('f'), roles: ['TEXTURE'], identityMatch: 'MATCH', quality: 'USABLE' },
    ],
    factObservations: [
      { factId: 'obs_color_conflict', field: 'colors', value: 'bright neon orange bottle', evidenceMediaIds: ['m_b'], origin: 'OBSERVED' },
    ],
  });
  assert.equal(partialMerged.staleRejected, false);
  assert.deepEqual(partialMerged.unknownObservedMediaIds, ['m_ghost']);
  assert.deepEqual(partialMerged.unanalyzedMediaIds, ['m_a']);
  assert.equal(partialMerged.conflicts.length, 1);
  assert.equal(partialMerged.conflicts[0].resolution, 'USER_CONFIRMED_PRESERVED');
  assert.equal(partialMerged.conflicts[0].confirmedValue, 'pastel sage green tube');
  assert.equal(partialMerged.factRecords.some(f => f.status === 'CONFIRMED' && f.value === 'pastel sage green tube'), true);

  // 2) Stale revision rejected — stale PACKAGING observation cannot bind!
  const stalePool = buildValidatedEvidencePool({
    inputRevision: 'rev-current',
    textual: { brand: 'Cleo', name: 'Soft Cleanser', category: 'Skincare', themeId: 'clinical-science', requestedRoles: ['hero', 'packaging'] },
    mediaInputs,
    primaryMediaId: 'm_a',
    externalObservations: {
      providerVersion: 'synthetic-vlm-fixture.v1',
      observedInputRevision: 'rev-obsolete',
      imageObservations: [{ mediaId: 'm_b', roles: ['PACKAGING'], identityMatch: 'MATCH', quality: 'USABLE' }],
    },
    profile: liveProfile,
  });
  assert.equal(stalePool.staleEvidenceRejected, true);
  assert.equal(stalePool.semanticEvidence.packaging.available, false);
  assert.equal(stalePool.coverageLedger.entries[0].analysisStatus, 'STALE');

  // 3) Input mutation invalidates inputDigest automatically
  const changedDigest = computeInputEvidenceDigest({
    ...baseInput,
    mediaInputs: [makeMedia({ mediaId: 'm_a', inputOrder: 0, derivativeSha256: sha('d'), userConfirmedIdentity: 'MATCH' }), mediaInputs[1]],
  });
  assert.notEqual(changedDigest, baseline.inputDigest);
});

test('DG-P02-ELG-01 Single-image Eligibility: one confirmed product image supports hero, hand-free lifestyle, artistic, and explicit alternate-hero fallback', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-elg-01',
    textual: {
      brand: 'Opaline',
      name: 'Peptide Hydra Cream',
      category: 'Skincare',
      productType: 'moisturizer jar',
      themeId: 'botanical-editorial',
      requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
      acknowledgedFallbackRoles: ['packaging'],
    },
    mediaInputs: [makeMedia({ mediaId: 'm_single', inputOrder: 0, derivativeSha256: sha('1'), userConfirmedIdentity: 'MATCH' })],
    primaryMediaId: 'm_single',
    profile: liveProfile,
  });

  const elg = evaluatePoolEligibility({
    pool,
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
    profile: liveProfile,
  });
  assert.equal(elg.allEligibleOrFallback, true);
  assert.equal(elg.hasIneligible, false);
  assert.deepEqual(elg.requiredFallbackRoles, ['packaging']);
  assert.equal(elg.advisories.some(a => a.code === 'SINGLE_REFERENCE_ONLY'), true);
});

test('DG-P02-ELG-02 Evidence-dependent Roles: packaging fallback requires explicit acknowledgment and texture fails closed without texture evidence', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-elg-02',
    textual: {
      brand: 'Opaline',
      name: 'Peptide Hydra Cream',
      category: 'Skincare',
      productType: 'moisturizer jar',
      themeId: 'clinical-science',
      requestedRoles: ['hero', 'packaging', 'texture'],
    },
    mediaInputs: [makeMedia({ mediaId: 'm_single', inputOrder: 0, derivativeSha256: sha('1'), userConfirmedIdentity: 'MATCH' })],
    primaryMediaId: 'm_single',
    profile: liveProfile,
  });

  const elg = evaluatePoolEligibility({ pool, requestedRoles: ['hero', 'packaging', 'texture'], profile: liveProfile });
  assert.equal(elg.eligibility.assignments.length, 3); // User requested 3 roles; never silently dropped
  assert.equal(elg.eligibility.assignments[1].status, 'FALLBACK');
  assert.equal(elg.eligibility.assignments[1].effectiveRole, 'alternate-hero');
  assert.equal(elg.eligibility.assignments[2].status, 'INELIGIBLE');
  assert.equal(elg.eligibility.assignments[2].status === 'INELIGIBLE' && elg.eligibility.assignments[2].reason, 'MISSING_TEXTURE');

  // Unacknowledged packaging fallback throws explicitly
  const ctx = makeContext({ generationId: 'gen_elg_02', requestedRoles: ['hero', 'packaging'] });
  assert.throws(
    () => prepareDesignCampaign({ context: ctx, references: pool.availableReferences, primaryMediaId: 'm_single', evidencePool: pool, profile: liveProfile }),
    /DESIGN_FALLBACK_NOT_ACKNOWLEDGED/,
  );
});

test('DG-P02-ELG-03 Advisory Versus Hard Failure: limited quality and complex background emit advisories without blocking while missing identity hard-fails', () => {
  const advisoryPool = buildValidatedEvidencePool({
    inputRevision: 'rev-elg-03-adv',
    textual: { brand: 'Luma', name: 'Soft Balm', category: 'Skincare', themeId: 'sculptural-luxury', requestedRoles: ['hero', 'artistic'] },
    mediaInputs: [
      makeMedia({ mediaId: 'm_limited', inputOrder: 0, derivativeSha256: sha('1'), userConfirmedIdentity: 'MATCH', quality: 'LIMITED', backgroundComplexity: 'COMPLEX' }),
    ],
    primaryMediaId: 'm_limited',
    profile: liveProfile,
  });
  const advElg = evaluatePoolEligibility({ pool: advisoryPool, requestedRoles: ['hero', 'artistic'], profile: liveProfile });
  assert.equal(advElg.allEligibleOrFallback, true);
  assert.equal(advElg.advisories.some(a => a.code === 'LIMITED_REFERENCE_QUALITY'), true);

  const hardFailPool = buildValidatedEvidencePool({
    inputRevision: 'rev-elg-03-hard',
    textual: { brand: 'Luma', name: 'Soft Balm', category: 'Skincare', themeId: 'sculptural-luxury', requestedRoles: ['hero'] },
    mediaInputs: [
      makeMedia({ mediaId: 'm_unconfirmed', inputOrder: 0, derivativeSha256: sha('2'), quality: 'USABLE' }),
    ],
    primaryMediaId: 'm_unconfirmed',
    profile: liveProfile,
  });
  const hardElg = evaluatePoolEligibility({ pool: hardFailPool, requestedRoles: ['hero'], profile: liveProfile });
  assert.equal(hardElg.hasIneligible, true);
  assert.equal(hardElg.eligibility.assignments[0].status === 'INELIGIBLE' && hardElg.eligibility.assignments[0].reason, 'NO_IDENTITY_REFERENCE');
});

test('DG-P02-REF-01 Complete Candidate Evaluation: late-uploaded relevant image at index 9 of 10 is evaluated and selected', () => {
  const tenInputs: CampaignSelectedMediaInput[] = Array.from({ length: 10 }, (_, idx) =>
    makeMedia({
      mediaId: `m_${String(idx + 1).padStart(2, '0')}`,
      inputOrder: idx,
      derivativeSha256: sha(((idx % 9) + 1).toString(16)).slice(0, 62) + String(idx).padStart(2, '0'),
      userConfirmedIdentity: 'MATCH',
      explicitRoles:
        idx === 0 ? ['FRONT']
          : idx === 5 ? ['PACKAGING']
            : idx === 9 ? ['TEXTURE']
              : ['ALTERNATE'],
    }),
  );

  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-ref-01',
    textual: {
      brand: 'PureLab',
      name: 'Niacinamide Gel Cream',
      category: 'Skincare',
      productType: 'moisturizer jar',
      themeId: 'clinical-science',
      requestedRoles: ['hero', 'packaging', 'texture'],
    },
    mediaInputs: tenInputs,
    primaryMediaId: 'm_01',
    profile: liveProfile,
  });

  const ctx = makeContext({ generationId: 'gen_ref_01', brand: 'PureLab', name: 'Niacinamide Gel Cream', productType: 'moisturizer jar', requestedRoles: ['hero', 'packaging', 'texture'] });
  const prepared = prepareDesignCampaign({ context: ctx, references: pool.availableReferences, primaryMediaId: 'm_01', evidencePool: pool, profile: liveProfile });

  const pkgSlot = prepared.slots.find(s => s.effectiveRole === 'packaging')!;
  const texSlot = prepared.slots.find(s => s.effectiveRole === 'texture')!;
  assert.equal(pkgSlot.selectionTrace.candidateMediaIds.length, 10);
  assert.deepEqual(pkgSlot.bindings.map(b => b.mediaId), ['m_01', 'm_06']);
  assert.deepEqual(texSlot.bindings.map(b => b.mediaId), ['m_01', 'm_10']);
});

test('DG-P02-REF-02 Role-specific Selection: different campaign roles bind different complementary references from the same pool', () => {
  const sixInputs: CampaignSelectedMediaInput[] = [
    makeMedia({ mediaId: 'm_front', inputOrder: 0, derivativeSha256: sha('1'), userConfirmedIdentity: 'MATCH', explicitRoles: ['FRONT'] }),
    makeMedia({ mediaId: 'm_alt', inputOrder: 1, derivativeSha256: sha('2'), userConfirmedIdentity: 'MATCH', explicitRoles: ['ALTERNATE'] }),
    makeMedia({ mediaId: 'm_pkg', inputOrder: 2, derivativeSha256: sha('3'), userConfirmedIdentity: 'MATCH', explicitRoles: ['PACKAGING'] }),
    makeMedia({ mediaId: 'm_scale', inputOrder: 3, derivativeSha256: sha('4'), userConfirmedIdentity: 'MATCH', explicitRoles: ['HUMAN_SCALE'] }),
    makeMedia({ mediaId: 'm_detail', inputOrder: 4, derivativeSha256: sha('5'), userConfirmedIdentity: 'MATCH', explicitRoles: ['APPLICATOR'] }),
    makeMedia({ mediaId: 'm_tex', inputOrder: 5, derivativeSha256: sha('6'), userConfirmedIdentity: 'MATCH', explicitRoles: ['TEXTURE'] }),
  ];

  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-ref-02',
    textual: {
      brand: 'Elan Botanics',
      name: 'Glow Vitamin C Ampoule',
      category: 'Skincare',
      productType: 'serum bottle',
      themeId: 'botanical-editorial',
      requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
    },
    mediaInputs: sixInputs,
    primaryMediaId: 'm_front',
    profile: liveProfile,
  });

  const ctx = makeContext({
    generationId: 'gen_ref_02',
    brand: 'Elan Botanics',
    name: 'Glow Vitamin C Ampoule',
    productType: 'serum bottle',
    themeId: 'botanical-editorial',
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
  });
  const prepared = prepareDesignCampaign({ context: ctx, references: pool.availableReferences, primaryMediaId: 'm_front', evidencePool: pool, profile: liveProfile });

  const secondaryByRole = Object.fromEntries(prepared.slots.map(s => [s.effectiveRole, s.bindings[1]?.mediaId]));
  assert.equal(secondaryByRole.packaging, 'm_pkg');
  assert.equal(secondaryByRole.lifestyle, 'm_scale');
  assert.equal(secondaryByRole.texture, 'm_tex');
  assert.equal(new Set(Object.values(secondaryByRole)).size >= 4, true, 'Distinct roles must select distinct role-relevant references');
});

test('DG-P02-REF-03 Capacity and Identity Constraints: honors maxReferences, byte limits, and excludes mismatch/unknown', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-ref-03',
    textual: { brand: 'Kira', name: 'Barrier Mist', category: 'Skincare', themeId: 'abstract-liquid', requestedRoles: ['hero', 'artistic'] },
    mediaInputs: [
      makeMedia({ mediaId: 'm_1', inputOrder: 0, derivativeSha256: sha('1'), sizeBytes: 1_500_000, userConfirmedIdentity: 'MATCH', explicitRoles: ['FRONT'] }),
      makeMedia({ mediaId: 'm_2_too_big_pair', inputOrder: 1, derivativeSha256: sha('2'), sizeBytes: 1_500_000, userConfirmedIdentity: 'MATCH', explicitRoles: ['APPLICATOR'] }),
      makeMedia({ mediaId: 'm_3_mismatch', inputOrder: 2, derivativeSha256: sha('3'), sizeBytes: 100_000, userConfirmedIdentity: 'MISMATCH', explicitRoles: ['ALTERNATE'] }),
      makeMedia({ mediaId: 'm_4_unknown', inputOrder: 3, derivativeSha256: sha('4'), sizeBytes: 100_000, explicitRoles: ['ALTERNATE'] }),
    ],
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });

  const ctx = makeContext({ generationId: 'gen_ref_03', requestedRoles: ['hero'] });
  const tightProfile: WorkerProfile = { ...liveProfile, maxTotalReferenceBytes: 2_000_000 };
  const prepared = prepareDesignCampaign({ context: ctx, references: pool.availableReferences, primaryMediaId: 'm_1', evidencePool: pool, profile: tightProfile });

  assert.deepEqual(prepared.slots[0].bindings.map(b => b.mediaId), ['m_1']);
  const excluded = new Map(prepared.slots[0].selectionTrace.excludedCandidates.map(e => [e.mediaId, e.reasons]));
  assert.ok(excluded.get('m_2_too_big_pair')!.includes('EXCEEDS_TOTAL_REFERENCE_BUDGET'));
  assert.ok(excluded.get('m_3_mismatch')!.includes('IDENTITY_MISMATCH'));
  assert.ok(excluded.get('m_4_unknown')!.includes('IDENTITY_UNRESOLVED'));

  const oneRefProfile: WorkerProfile = { ...liveProfile, maxReferences: 1 };
  const singleCap = prepareDesignCampaign({ context: ctx, references: pool.availableReferences, primaryMediaId: 'm_1', evidencePool: pool, profile: oneRefProfile });
  assert.equal(singleCap.slots[0].bindings.length, 1);
});

test('DG-P02-REF-04 Determinism and Duplicate Handling: identical under reordered inputs and duplicate content never consumes capacity', () => {
  const baseMedia: CampaignSelectedMediaInput[] = [
    makeMedia({ mediaId: 'm_primary', inputOrder: 0, derivativeSha256: sha('1'), userConfirmedIdentity: 'MATCH', explicitRoles: ['FRONT'] }),
    makeMedia({ mediaId: 'm_dup_of_primary', inputOrder: 1, derivativeSha256: sha('1'), userConfirmedIdentity: 'MATCH', explicitRoles: ['FRONT'] }),
    makeMedia({ mediaId: 'm_pkg_a', inputOrder: 2, derivativeSha256: sha('2'), userConfirmedIdentity: 'MATCH', explicitRoles: ['PACKAGING'] }),
    makeMedia({ mediaId: 'm_pkg_b_dup', inputOrder: 3, derivativeSha256: sha('2'), userConfirmedIdentity: 'MATCH', explicitRoles: ['PACKAGING'] }),
  ];

  const poolA = buildValidatedEvidencePool({
    inputRevision: 'rev-ref-04',
    textual: { brand: 'Sol', name: 'Sun Fluid', category: 'Skincare', themeId: 'optical-art', requestedRoles: ['hero', 'packaging'] },
    mediaInputs: baseMedia,
    primaryMediaId: 'm_primary',
    profile: liveProfile,
  });
  const poolB = buildValidatedEvidencePool({
    inputRevision: 'rev-ref-04',
    textual: { brand: 'Sol', name: 'Sun Fluid', category: 'Skincare', themeId: 'optical-art', requestedRoles: ['hero', 'packaging'] },
    mediaInputs: [...baseMedia].reverse(),
    primaryMediaId: 'm_primary',
    profile: liveProfile,
  });

  const ctx = makeContext({ generationId: 'gen_ref_04', requestedRoles: ['hero', 'packaging'], themeId: 'optical-art' });
  const plan = buildBaselineCampaignPlan({ context: ctx, eligibility: evaluatePoolEligibility({ pool: poolA, requestedRoles: ['hero', 'packaging'], profile: liveProfile }), acknowledgedFallbackRoles: [] }).plan;

  const resA = selectReferencesWithTrace({ asset: plan.assets[1], references: poolA.availableReferences, primaryMediaId: 'm_primary', profile: liveProfile });
  const resB = selectReferencesWithTrace({ asset: plan.assets[1], references: [...poolB.availableReferences].reverse(), primaryMediaId: 'm_primary', profile: liveProfile });

  assert.deepEqual(resA, resB);
  assert.deepEqual(resA.bindings.map(b => b.mediaId), ['m_primary', 'm_pkg_a']);
  const excludedMap = new Map(resA.trace.excludedCandidates.map(e => [e.mediaId, e.reasons]));
  assert.ok(excludedMap.get('m_dup_of_primary')!.includes('DUPLICATE_CONTENT'));
  assert.ok(excludedMap.get('m_pkg_b_dup')!.includes('DUPLICATE_CONTENT'));
});

test('DG-P02-REF-05 Selection Explainability: selected and excluded references carry inspectable reasons and fallback metadata', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-ref-05',
    textual: {
      brand: 'Nara',
      name: 'Glow Lip Oil',
      category: 'Cosmetics',
      productType: 'cosmetic compact',
      themeId: 'modern-bold',
      requestedRoles: ['hero', 'packaging'],
      acknowledgedFallbackRoles: ['packaging'],
    },
    mediaInputs: [
      makeMedia({ mediaId: 'm_main', inputOrder: 0, derivativeSha256: sha('1'), userConfirmedIdentity: 'MATCH', explicitRoles: ['FRONT'] }),
      makeMedia({ mediaId: 'm_alt', inputOrder: 1, derivativeSha256: sha('2'), userConfirmedIdentity: 'MATCH', explicitRoles: ['ALTERNATE'] }),
      makeMedia({ mediaId: 'm_extra_detail', inputOrder: 2, derivativeSha256: sha('3'), userConfirmedIdentity: 'MATCH', explicitRoles: ['APPLICATOR'] }),
    ],
    primaryMediaId: 'm_main',
    profile: liveProfile,
  });

  const ctx = makeContext({ generationId: 'gen_ref_05', requestedRoles: ['hero', 'packaging'], themeId: 'modern-bold' });
  const prepared = prepareDesignCampaign({
    context: ctx,
    references: pool.availableReferences,
    primaryMediaId: 'm_main',
    evidencePool: pool,
    acknowledgedFallbackRoles: ['packaging'],
    profile: liveProfile,
  });

  const altHeroTrace = prepared.slots[1].selectionTrace;
  assert.equal(altHeroTrace.fallbackDecision.applied, true);
  assert.equal(altHeroTrace.fallbackDecision.requestedRole, 'packaging');
  assert.equal(altHeroTrace.fallbackDecision.effectiveRole, 'alternate-hero');
  assert.equal(altHeroTrace.fallbackDecision.reason, 'MISSING_PACKAGING');
  assert.ok(altHeroTrace.selectionReasons['m_main'].includes('PRIMARY_IDENTITY_ANCHOR'));
  assert.ok(altHeroTrace.selectionReasons['m_alt'].includes('ROLE_COMPLEMENTARY_EVIDENCE'));
  assert.equal(altHeroTrace.excludedCandidates.some(e => e.mediaId === 'm_extra_detail' && e.reasons.includes('OUTRANKED_BY_CAPACITY')), true);
});

test('DG-P02-INT-01 Campaign Preparation Compatibility: Baseline Planner and external CampaignPlan fixtures consume the same evidence policy', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-int-01',
    textual: {
      brand: 'Ciel Skincare',
      name: 'Barrier Soothing Serum',
      category: 'Skincare',
      productType: 'serum bottle',
      themeId: 'sculptural-luxury',
      requestedRoles: ['hero', 'packaging'],
    },
    mediaInputs: [
      makeMedia({ mediaId: 'm_1', inputOrder: 0, derivativeSha256: sha('1'), userConfirmedIdentity: 'MATCH', explicitRoles: ['FRONT'] }),
      makeMedia({ mediaId: 'm_2', inputOrder: 1, derivativeSha256: sha('2'), userConfirmedIdentity: 'MATCH', explicitRoles: ['PACKAGING'] }),
    ],
    primaryMediaId: 'm_1',
    profile: liveProfile,
  });

  const ctx = makeContext({ generationId: 'gen_int_01', brand: 'Ciel Skincare', name: 'Barrier Soothing Serum', productType: 'serum bottle', themeId: 'sculptural-luxury', requestedRoles: ['hero', 'packaging'] });
  const baselinePrep = prepareDesignCampaign({ context: ctx, references: pool.availableReferences, primaryMediaId: 'm_1', evidencePool: pool, profile: liveProfile });

  // External LLM-style CampaignPlan fixture consuming the exact same P02 evidencePool & selector
  const externalPlan: CampaignPlan = {
    generationId: ctx.generationId,
    concept: 'External planner sculptural travertine beauty campaign for Ciel Skincare Barrier Soothing Serum',
    theme: getBaselineThemeSpec('sculptural-luxury'),
    assets: [
      {
        slotId: 'ext_hero',
        requestedRole: 'hero',
        effectiveRole: 'hero',
        scene: 'Upright serum bottle resting on carved travertine plinth with architectural sunlit shadow.',
        framing: 'Eye-level three-quarter editorial framing with generous top negative space',
        lighting: 'Directional warm sunlight casting crisp elongated shadows',
        requiredObjects: [{ name: 'Ciel Skincare Barrier Soothing Serum', count: 1 }],
        props: ['travertine plinth'],
        preferredReferences: ['FRONT'],
        requiredReferences: [],
      },
      {
        slotId: 'ext_pkg',
        requestedRole: 'packaging',
        effectiveRole: 'packaging',
        scene: 'Serum bottle paired beside its verified outer carton on warm sand-toned stone.',
        framing: 'Balanced medium packshot showing bottle and verified retail box together',
        lighting: 'Soft directional studio daylight highlighting matte paper texture',
        requiredObjects: [{ name: 'Ciel Skincare Barrier Soothing Serum', count: 1 }, { name: 'Verified outer carton', count: 1 }],
        props: ['limestone ledge'],
        preferredReferences: ['FRONT', 'PACKAGING'],
        requiredReferences: ['PACKAGING'],
      },
    ],
  };

  const externalPrep = prepareDesignCampaign({
    context: ctx,
    plan: externalPlan,
    references: pool.availableReferences,
    primaryMediaId: 'm_1',
    evidencePool: pool,
    profile: liveProfile,
  });

  assert.equal(externalPrep.planningProvenance, null);
  assert.deepEqual(externalPrep.eligibility, baselinePrep.eligibility);
  assert.deepEqual(externalPrep.slots[1].bindings.map(b => b.mediaId), ['m_1', 'm_2']);
  assert.equal(externalPrep.inputCoverage.summary.boundReferenceCount, 2);
});

test('DG-P02-INT-02 P01 Regression: all six canonical themes and Theme Visual DNA separation stay intact through P02 evidence pool', () => {
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-int-02',
    textual: {
      brand: 'Breeze Derm',
      name: 'Hydro Gel Moisturizer',
      category: 'Skincare',
      productType: 'moisturizer jar',
      themeId: 'clinical-science',
      requestedRoles: ['hero', 'lifestyle', 'artistic'],
    },
    mediaInputs: [makeMedia({ mediaId: 'm_jar', inputOrder: 0, derivativeSha256: sha('7'), userConfirmedIdentity: 'MATCH' })],
    primaryMediaId: 'm_jar',
    profile: liveProfile,
  });

  const digests = new Set<string>();
  for (const themeId of CANONICAL_THEME_IDS) {
    const dna = getThemeVisualDna(themeId);
    assert.equal(dna.themeId, themeId);
    const ctx = makeContext({
      generationId: `gen_p01_${themeId}`,
      brand: 'Breeze Derm',
      name: 'Hydro Gel Moisturizer',
      productType: 'moisturizer jar',
      themeId,
      requestedRoles: ['hero', 'lifestyle', 'artistic'],
    });
    const prepared = prepareDesignCampaign({ context: ctx, references: pool.availableReferences, primaryMediaId: 'm_jar', evidencePool: pool, profile: liveProfile });
    assert.equal(prepared.slots.length, 3);
    assert.equal(new Set(prepared.slots.map(s => s.spec.prompt.textDigest)).size, 3);
    digests.add(prepared.slots[0].spec.prompt.textDigest);
  }
  assert.equal(digests.size, 6);
});

test('DG-P02-GEN-01 Product Generalization: 5 containers across 1/2/3/6/10 inputs and edge conditions without historical leakage', () => {
  const cases: readonly {
    readonly brand: string;
    readonly name: string;
    readonly category: 'Skincare' | 'Cosmetics';
    readonly container: string;
    readonly count: 1 | 2 | 3 | 6 | 10;
    readonly themeId: DesignThemeId;
  }[] = [
    { brand: 'Aera', name: 'Peptide Repair Serum', category: 'Skincare', container: 'serum dropper bottle', count: 1, themeId: 'sculptural-luxury' },
    { brand: 'Helio', name: 'Invisible UV Milk SPF50', category: 'Skincare', container: 'sunscreen tube', count: 2, themeId: 'clinical-science' },
    { brand: 'Nube', name: 'Ceramide Barrier Cream', category: 'Skincare', container: 'moisturizer jar', count: 3, themeId: 'botanical-editorial' },
    { brand: 'Tide', name: 'Amino Foaming Cleanser', category: 'Skincare', container: 'pump bottle', count: 6, themeId: 'abstract-liquid' },
    { brand: 'Velour', name: 'Silk Blur Cushion', category: 'Cosmetics', container: 'cosmetic compact', count: 10, themeId: 'modern-bold' },
  ];

  for (const item of cases) {
    const mediaInputs: CampaignSelectedMediaInput[] = Array.from({ length: item.count }, (_, idx) =>
      makeMedia({
        mediaId: `${item.brand.toLowerCase()}_m_${idx}`,
        inputOrder: idx,
        derivativeSha256: sha(((idx % 9) + 1).toString(16)).slice(0, 62) + String(idx).padStart(2, '0'),
        userConfirmedIdentity: idx === 0 || idx === item.count - 1 ? 'MATCH' : idx === 1 && item.count >= 6 ? 'MISMATCH' : 'MATCH',
        quality: idx === 0 && item.count === 1 ? 'LIMITED' : 'USABLE',
        backgroundComplexity: idx === 0 ? 'COMPLEX' : 'CLEAN',
        explicitRoles:
          item.count >= 6 && idx === item.count - 1 ? ['PACKAGING']
            : item.count >= 10 && idx === item.count - 2 ? ['TEXTURE']
              : undefined,
      }),
    );

    const requestedRoles: RequestedRole[] = item.count >= 10
      ? ['hero', 'packaging', 'lifestyle', 'artistic', 'texture']
      : item.count >= 6
        ? ['hero', 'packaging', 'lifestyle', 'artistic']
        : ['hero', 'lifestyle', 'artistic'];

    const pool = buildValidatedEvidencePool({
      inputRevision: `rev-gen-${item.brand}`,
      textual: {
        brand: item.brand,
        name: item.name,
        category: item.category,
        productType: item.container,
        themeId: item.themeId,
        requestedRoles,
      },
      mediaInputs,
      primaryMediaId: mediaInputs[0].mediaId,
      profile: liveProfile,
    });

    const ctx = makeContext({
      generationId: `gen_${item.brand.toLowerCase()}`,
      brand: item.brand,
      name: item.name,
      category: item.category,
      productType: item.container,
      themeId: item.themeId,
      requestedRoles,
    });

    const prepared = prepareDesignCampaign({
      context: ctx,
      references: pool.availableReferences,
      primaryMediaId: mediaInputs[0].mediaId,
      evidencePool: pool,
      profile: liveProfile,
    });

    assert.equal(prepared.inputCoverage.summary.totalSelected, item.count);
    assert.equal(prepared.inputCoverage.summary.accounted, item.count);
    assert.equal(prepared.slots.length, requestedRoles.length);

    for (const slot of prepared.slots) {
      assert.equal(slot.bindings.length <= liveProfile.maxReferences, true);
      assert.equal(slot.spec.prompt.text.includes('Good Molecules'), false);
      assert.equal(slot.spec.prompt.text.toLowerCase().includes('amber'), false);
    }
  }
});
