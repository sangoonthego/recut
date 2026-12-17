import assert from 'node:assert/strict';
import { test } from 'node:test';
import fluxProfileDoc from '../design-worker/flux3-int8-convrot-profile.json';
import {
  buildBaselineCampaignPlan,
  evaluateBaselineEligibility,
  type CreativeContext,
  type ReferenceRole,
  type RequestedRole,
} from '../src/design-generation/baseline-planner';
import { CANONICAL_THEME_IDS, type DesignThemeId } from '../src/design-generation/baseline-themes';
import { designDigest, validateDesign, type WorkerProfile } from '../src/design-generation/contract';
import { prepareDesignCampaign } from '../src/design-generation/prepare-campaign';
import { selectReferences, type AvailableReference } from '../src/design-generation/references';

const liveProfile = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');

function makeRef(options: {
  mediaId: string;
  hashChar: string;
  roles: ReferenceRole[];
  identityMatch?: 'MATCH' | 'UNKNOWN' | 'MISMATCH';
  quality?: 'USABLE' | 'LIMITED' | 'UNUSABLE';
  sizeBytes?: number;
  observed?: boolean;
}): AvailableReference {
  const sha256 = options.hashChar.repeat(64);
  return {
    derivativeAssetId: `drv_${options.mediaId}`,
    derivativeSha256: sha256,
    sizeBytes: options.sizeBytes ?? 160_000,
    metadata: {
      mediaId: options.mediaId,
      sha256,
      roles: options.roles,
      identityMatch: options.identityMatch ?? 'MATCH',
      quality: options.quality ?? 'USABLE',
      evidence: options.observed
        ? [{ mediaId: options.mediaId, observation: `Observed ${options.roles.join(', ')}` }]
        : [],
    },
  };
}

function makeContext(options: {
  generationId?: string;
  brand?: string;
  name?: string;
  productType?: string;
  themeId?: DesignThemeId;
  requestedRoles: RequestedRole[];
}): CreativeContext {
  const generationId = options.generationId ?? 'gen_adaptive_test';
  const brand = options.brand ?? 'Lumina Skin';
  const name = options.name ?? 'Barrier Repair Moisturizer Jar';
  const settings: CreativeContext['settings'] = {
    themeId: options.themeId ?? 'clinical-science',
    requestedRoles: options.requestedRoles,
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
      projectId: 'proj_adaptive',
      productId: 'prd_adaptive',
      version: 1,
      facts: {
        brand,
        name,
        category: 'Skincare',
        productType: options.productType ?? 'moisturizer jar',
        summary: `${brand} ${name} daily skincare product.`,
        benefits: [],
        usps: [],
        ingredients: [],
        claims: [],
        useCases: [],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'baseline',
        modelVersion: 'adaptive-test',
        promptVersion: 'v1',
        configurationVersion: 'v1',
        inputDigest: digest,
        simulated: true,
        createdAt: '2026-12-16T00:00:00Z',
      },
      status: 'approved',
      confirmedAt: '2026-12-16T00:00:00Z',
    },
    visualProfileId: `vp_${generationId}`,
    visualFacts: [],
    approvedFacts: [],
    settings,
  };
}

test('DG-ADAPT-01 minimum input: 1 confirmed image suffices while invalid, unconfirmed, or missing refs fail closed', () => {
  const singleFront = makeRef({ mediaId: 'ref_primary', hashChar: '1', roles: ['FRONT'] });
  const singleUnclassified = makeRef({ mediaId: 'ref_unclass', hashChar: '2', roles: ['UNCLASSIFIED'] });

  // 1 valid confirmed product image enables hero, lifestyle, artistic immediately
  const oneRefResult = evaluateBaselineEligibility({
    requestedRoles: ['hero', 'lifestyle', 'artistic'],
    references: [singleFront],
    primaryMediaId: 'ref_primary',
    profile: liveProfile,
  });
  assert.equal(oneRefResult.allEligibleOrFallback, true);
  assert.equal(oneRefResult.hasIneligible, false);
  assert.equal(oneRefResult.evidence.coverageTier, 'BASIC');
  assert.equal(oneRefResult.evidence.identityEvidence.available, true);
  assert.equal(oneRefResult.evidence.identityEvidence.provenance, 'USER_CONFIRMED');

  // Even an UNCLASSIFIED primary image with confirmed MATCH enables core roles
  const unclassifiedPrimary = evaluateBaselineEligibility({
    requestedRoles: ['hero', 'lifestyle', 'artistic'],
    references: [singleUnclassified],
    primaryMediaId: 'ref_unclass',
    profile: liveProfile,
  });
  assert.equal(unclassifiedPrimary.allEligibleOrFallback, true);

  // Zero valid references fails closed with NO_IDENTITY_REFERENCE
  const zeroRefs = evaluateBaselineEligibility({
    requestedRoles: ['hero'],
    references: [],
    primaryMediaId: 'ref_primary',
    profile: liveProfile,
  });
  assert.equal(zeroRefs.hasIneligible, true);
  assert.equal(zeroRefs.eligibility.assignments[0].status, 'INELIGIBLE');
  assert.equal(
    zeroRefs.eligibility.assignments[0].status === 'INELIGIBLE' && zeroRefs.eligibility.assignments[0].reason,
    'NO_IDENTITY_REFERENCE',
  );

  // Unconfirmed identity (UNKNOWN or MISMATCH) fails closed
  const unconfirmed = evaluateBaselineEligibility({
    requestedRoles: ['hero'],
    references: [makeRef({ mediaId: 'ref_u', hashChar: '3', roles: ['FRONT'], identityMatch: 'UNKNOWN' })],
    primaryMediaId: 'ref_u',
    profile: liveProfile,
  });
  assert.equal(unconfirmed.hasIneligible, true);

  // Corrupted derivative hash fails closed with DESIGN_REFERENCE_INTEGRITY
  const corrupted: AvailableReference = { ...singleFront, derivativeSha256: 'f'.repeat(64) };
  assert.throws(
    () =>
      evaluateBaselineEligibility({
        requestedRoles: ['hero'],
        references: [corrupted],
        primaryMediaId: 'ref_primary',
        profile: liveProfile,
      }),
    /DESIGN_REFERENCE_INTEGRITY/,
  );
});

test('DG-ADAPT-02 evidence assessment separates provenance, qualitative tiers, and non-blocking advisories from hard constraints', () => {
  // 1 image carrying verified FRONT + PACKAGING achieves ENHANCED coverage
  const singleWithPackaging = makeRef({
    mediaId: 'ref_front_pkg',
    hashChar: '1',
    roles: ['FRONT', 'PACKAGING'],
    observed: true,
  });
  const singlePackEval = evaluateBaselineEligibility({
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
    references: [singleWithPackaging],
    primaryMediaId: 'ref_front_pkg',
    profile: liveProfile,
  });
  assert.equal(singlePackEval.evidence.coverageTier, 'ENHANCED');
  assert.equal(singlePackEval.evidence.identityEvidence.provenance, 'PROVIDER_OBSERVED');
  assert.equal(singlePackEval.evidence.packagingEvidence.insidePrimary, true);
  assert.equal(singlePackEval.evidence.packagingEvidence.hasSeparateFrontReference, false);

  // 5 uploaded images where 4 are UNCLASSIFIED/UNKNOWN stays BASIC — image count != semantic certainty
  const fiveMostlyUnclassified = [
    makeRef({ mediaId: 'ref_1', hashChar: 'a', roles: ['FRONT'] }),
    makeRef({ mediaId: 'ref_2', hashChar: 'b', roles: ['UNCLASSIFIED'], identityMatch: 'UNKNOWN' }),
    makeRef({ mediaId: 'ref_3', hashChar: 'c', roles: ['UNCLASSIFIED'], identityMatch: 'UNKNOWN' }),
    makeRef({ mediaId: 'ref_4', hashChar: 'd', roles: ['UNCLASSIFIED'], identityMatch: 'UNKNOWN' }),
    makeRef({ mediaId: 'ref_5', hashChar: 'e', roles: ['UNCLASSIFIED'], identityMatch: 'UNKNOWN' }),
  ];
  const fiveEval = evaluateBaselineEligibility({
    requestedRoles: ['hero', 'lifestyle', 'artistic'],
    references: fiveMostlyUnclassified,
    primaryMediaId: 'ref_1',
    profile: liveProfile,
  });
  assert.equal(fiveEval.evidence.coverageTier, 'BASIC');
  assert.equal(fiveEval.evidence.viewCoverage.unclassifiedReferenceCount, 4);
  assert.equal(fiveEval.allEligibleOrFallback, true);
  assert.ok(fiveEval.advisories.some(item => item.code === 'UNCLASSIFIED_SECONDARY_REFERENCES'));
  assert.ok(fiveEval.advisories.some(item => item.code === 'SINGLE_REFERENCE_ONLY'));

  // Rich verified evidence across distinct semantic roles reaches RICH coverage
  const richRefs = [
    makeRef({ mediaId: 'ref_f', hashChar: '1', roles: ['FRONT'], observed: true }),
    makeRef({ mediaId: 'ref_a', hashChar: '2', roles: ['ALTERNATE'], observed: true }),
    makeRef({ mediaId: 'ref_p', hashChar: '3', roles: ['PACKAGING'], observed: true }),
    makeRef({ mediaId: 'ref_t', hashChar: '4', roles: ['TEXTURE'], observed: true }),
    makeRef({ mediaId: 'ref_h', hashChar: '5', roles: ['HUMAN_SCALE'], observed: true }),
  ];
  const richEval = evaluateBaselineEligibility({
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
    references: richRefs,
    primaryMediaId: 'ref_f',
    profile: liveProfile,
  });
  assert.equal(richEval.evidence.coverageTier, 'RICH');
  assert.equal(richEval.hasIneligible, false);
  assert.equal(richEval.requiredFallbackRoles.length, 0);
  assert.equal(richEval.advisories.length, 0);
});

test('DG-ADAPT-03 role adaptation: primary-image packaging, single-ref roles, explicit fallback, and honest texture gating', () => {
  // Primary image containing verified PACKAGING succeeds cleanly with 1 reference (fixes prior DESIGN_REFERENCE_REQUIRED bug)
  const primaryWithPackaging = makeRef({
    mediaId: 'ref_pkg_primary',
    hashChar: '1',
    roles: ['FRONT', 'PACKAGING'],
    observed: true,
  });
  const pkgPrepared = prepareDesignCampaign({
    context: makeContext({ requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'] }),
    references: [primaryWithPackaging],
    primaryMediaId: 'ref_pkg_primary',
    profile: liveProfile,
  });
  const pkgSlot = pkgPrepared.slots.find(slot => slot.requestedRole === 'packaging')!;
  assert.equal(pkgSlot.effectiveRole, 'packaging');
  assert.equal(pkgSlot.bindings.length, 1);
  assert.equal(pkgSlot.bindings[0].role, 'PACKAGING');
  assert.match(pkgSlot.spec.prompt.text, /verified visible packaging/i);

  // Single FRONT-only reference: packaging requires explicit fallback ack
  const frontOnly = makeRef({ mediaId: 'ref_front', hashChar: '2', roles: ['FRONT'] });
  assert.throws(
    () =>
      prepareDesignCampaign({
        context: makeContext({ requestedRoles: ['hero', 'packaging'] }),
        references: [frontOnly],
        primaryMediaId: 'ref_front',
        profile: liveProfile,
        acknowledgedFallbackRoles: [],
      }),
    /DESIGN_FALLBACK_NOT_ACKNOWLEDGED/,
  );

  // With explicit ack, packaging becomes alternate-hero and preserves requested vs effective role
  const fallbackPrepared = prepareDesignCampaign({
    context: makeContext({ requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'] }),
    references: [frontOnly],
    primaryMediaId: 'ref_front',
    profile: liveProfile,
    acknowledgedFallbackRoles: ['packaging'],
  });
  assert.deepEqual(
    fallbackPrepared.slots.map(s => [s.requestedRole, s.effectiveRole]),
    [
      ['hero', 'hero'],
      ['packaging', 'alternate-hero'],
      ['lifestyle', 'lifestyle'],
      ['artistic', 'artistic'],
    ],
  );
  const lifestyleSlot = fallbackPrepared.slots.find(s => s.requestedRole === 'lifestyle')!;
  assert.match(lifestyleSlot.spec.prompt.text, /hand-free.*no hands or people/i);

  // Verified HUMAN_SCALE enables scale-accurate lifestyle
  const withScale = [
    frontOnly,
    makeRef({ mediaId: 'ref_scale', hashChar: '3', roles: ['HUMAN_SCALE'], observed: true }),
  ];
  const scalePrepared = prepareDesignCampaign({
    context: makeContext({ requestedRoles: ['lifestyle'] }),
    references: withScale,
    primaryMediaId: 'ref_front',
    profile: liveProfile,
  });
  assert.equal(scalePrepared.slots[0].bindings.length, 2);
  assert.equal(scalePrepared.slots[0].bindings[1].role, 'HUMAN_SCALE');
  assert.match(scalePrepared.slots[0].spec.prompt.text, /scale-accurate/i);

  // Missing TEXTURE fails closed without fabricating texture or inventing unsupported enum
  const fiveRequested = evaluateBaselineEligibility({
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
    references: [frontOnly],
    primaryMediaId: 'ref_front',
    profile: liveProfile,
  });
  const texAssignment = fiveRequested.eligibility.assignments.find(a => a.requestedRole === 'texture')!;
  assert.equal(texAssignment.status, 'INELIGIBLE');
  assert.equal(texAssignment.status === 'INELIGIBLE' && texAssignment.reason, 'MISSING_TEXTURE');
  assert.throws(
    () =>
      prepareDesignCampaign({
        context: makeContext({ requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'] }),
        references: [frontOnly],
        primaryMediaId: 'ref_front',
        profile: liveProfile,
        acknowledgedFallbackRoles: ['packaging'],
      }),
    /DESIGN_ROLE_INELIGIBLE/,
  );

  // Verified TEXTURE (separate or inside primary) succeeds cleanly
  const primaryWithTexture = makeRef({
    mediaId: 'ref_tex_primary',
    hashChar: '4',
    roles: ['FRONT', 'TEXTURE'],
    observed: true,
  });
  const texPrepared = prepareDesignCampaign({
    context: makeContext({ requestedRoles: ['texture'] }),
    references: [primaryWithTexture],
    primaryMediaId: 'ref_tex_primary',
    profile: liveProfile,
  });
  assert.equal(texPrepared.slots[0].effectiveRole, 'texture');
  assert.equal(texPrepared.slots[0].bindings.length, 1);
  assert.equal(texPrepared.slots[0].bindings[0].role, 'TEXTURE');
});

test('DG-ADAPT-04 reference selector reuses 1 ref without duplicate padding and deterministically selects complementary views', () => {
  const frontOnly = makeRef({ mediaId: 'ref_front', hashChar: '1', roles: ['FRONT'] });
  const prepared = prepareDesignCampaign({
    context: makeContext({ requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'] }),
    references: [frontOnly],
    primaryMediaId: 'ref_front',
    profile: liveProfile,
    acknowledgedFallbackRoles: ['packaging'],
  });
  for (const slot of prepared.slots) {
    assert.equal(slot.bindings.length, 1, `slot ${slot.slotId} must not duplicate single reference`);
    assert.equal(slot.bindings[0].mediaId, 'ref_front');
  }

  // Multi-reference deterministic selection respects maxReferences <= 2 and ignores unclassified extras
  const multiRefs = [
    frontOnly,
    makeRef({ mediaId: 'ref_alt', hashChar: '2', roles: ['ALTERNATE'], observed: true }),
    makeRef({ mediaId: 'ref_unclass', hashChar: '3', roles: ['UNCLASSIFIED'], identityMatch: 'MATCH' }),
    makeRef({ mediaId: 'ref_mismatch', hashChar: '4', roles: ['PACKAGING'], identityMatch: 'MISMATCH' }),
  ];
  const eligibility = evaluateBaselineEligibility({
    requestedRoles: ['hero', 'artistic'],
    references: multiRefs,
    primaryMediaId: 'ref_front',
    profile: liveProfile,
  });
  const plan = buildBaselineCampaignPlan({
    context: makeContext({ requestedRoles: ['hero', 'artistic'] }),
    eligibility,
    acknowledgedFallbackRoles: [],
  }).plan;

  const forward = selectReferences({
    asset: plan.assets[0],
    references: multiRefs,
    primaryMediaId: 'ref_front',
    profile: liveProfile,
    acknowledgedFallbackRoles: [],
  });
  const reversed = selectReferences({
    asset: plan.assets[0],
    references: [...multiRefs].reverse(),
    primaryMediaId: 'ref_front',
    profile: liveProfile,
    acknowledgedFallbackRoles: [],
  });
  assert.deepEqual(forward, reversed);
  assert.equal(forward.length, 2);
  assert.deepEqual(forward.map(b => b.role), ['FRONT', 'ALTERNATE']);
  assert.ok(forward.every(b => b.mediaId !== 'ref_unclass' && b.mediaId !== 'ref_mismatch'));
});

test('DG-ADAPT-05 single-reference prompt adaptation across all 6 canonical themes and 1/3/4-image collections', () => {
  const frontOnly = makeRef({ mediaId: 'ref_single', hashChar: '7', roles: ['FRONT'] });
  const twoRefs = [
    frontOnly,
    makeRef({ mediaId: 'ref_alt', hashChar: '8', roles: ['ALTERNATE'], observed: true }),
  ];

  // Single-ref vs multi-ref preservation language adapts cleanly
  const singleHero = prepareDesignCampaign({
    context: makeContext({ requestedRoles: ['hero'], themeId: 'clinical-science' }),
    references: [frontOnly],
    primaryMediaId: 'ref_single',
    profile: liveProfile,
  });
  const multiHero = prepareDesignCampaign({
    context: makeContext({ requestedRoles: ['hero'], themeId: 'clinical-science' }),
    references: twoRefs,
    primaryMediaId: 'ref_single',
    profile: liveProfile,
  });
  assert.match(singleHero.slots[0].spec.prompt.text, /Use image 1 as the primary identity reference/);
  assert.match(singleHero.slots[0].spec.prompt.text, /without inventing unseen sides/);
  assert.doesNotMatch(multiHero.slots[0].spec.prompt.text, /Use image 1 as the primary identity reference/);

  // 3-image eligible collection (hero, lifestyle, artistic) works from 1 photo with zero fallbacks
  const threeImage = prepareDesignCampaign({
    context: makeContext({ requestedRoles: ['hero', 'lifestyle', 'artistic'], themeId: 'sculptural-luxury' }),
    references: [frontOnly],
    primaryMediaId: 'ref_single',
    profile: liveProfile,
  });
  assert.equal(threeImage.slots.length, 3);
  assert.equal(new Set(threeImage.slots.map(s => s.spec.prompt.textDigest)).size, 3);

  // All 6 themes produce distinct, bounded, deterministic single-reference prompts
  const heroDigests = new Set<string>();
  for (const themeId of CANONICAL_THEME_IDS) {
    const first = prepareDesignCampaign({
      context: makeContext({ generationId: `gen_${themeId}`, requestedRoles: ['hero', 'artistic'], themeId }),
      references: [frontOnly],
      primaryMediaId: 'ref_single',
      profile: liveProfile,
    });
    const second = prepareDesignCampaign({
      context: makeContext({ generationId: `gen_${themeId}`, requestedRoles: ['hero', 'artistic'], themeId }),
      references: [frontOnly],
      primaryMediaId: 'ref_single',
      profile: liveProfile,
    });
    assert.deepEqual(first, second);
    for (const slot of first.slots) {
      assert.ok(Buffer.byteLength(slot.spec.prompt.text) <= liveProfile.maxPromptBytes);
      assert.match(slot.spec.prompt.text, new RegExp(themeId));
      assert.match(slot.spec.prompt.text, /no slogans, claims, captions, watermarks/);
    }
    heroDigests.add(first.slots[0].spec.prompt.textDigest);
  }
  assert.equal(heroDigests.size, CANONICAL_THEME_IDS.length);
});
