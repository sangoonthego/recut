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
import {
  CANONICAL_THEME_IDS,
  getBaselineThemeSpec,
  type DesignThemeId,
} from '../src/design-generation/baseline-themes';
import { designDigest, validateDesign, type WorkerProfile } from '../src/design-generation/contract';
import {
  DEFAULT_BASE_SEED,
  DEFAULT_FLUX_SAMPLING,
  prepareDesignCampaign,
} from '../src/design-generation/prepare-campaign';
import type { AvailableReference } from '../src/design-generation/references';

const liveFluxProfile = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');

function hexHash(ch: string): string {
  return ch.repeat(64);
}

function makeReference(options: {
  mediaId: string;
  hashChar: string;
  roles: ReferenceRole[];
  identityMatch?: 'MATCH' | 'UNKNOWN' | 'MISMATCH';
  quality?: 'USABLE' | 'LIMITED' | 'UNUSABLE';
  sizeBytes?: number;
}): AvailableReference {
  const sha256 = hexHash(options.hashChar);
  return {
    derivativeAssetId: `drv_${options.mediaId}`,
    derivativeSha256: sha256,
    sizeBytes: options.sizeBytes ?? 180_000,
    metadata: {
      mediaId: options.mediaId,
      sha256,
      roles: options.roles,
      identityMatch: options.identityMatch ?? 'MATCH',
      quality: options.quality ?? 'USABLE',
      evidence: [],
    },
  };
}

function makeContext(options: {
  generationId: string;
  brand: string;
  name: string;
  category?: 'Skincare' | 'Cosmetics';
  productType?: string;
  summary?: string;
  themeId?: DesignThemeId;
  requestedRoles?: RequestedRole[];
  visualFacts?: CreativeContext['visualFacts'];
}): CreativeContext {
  const settings: CreativeContext['settings'] = {
    themeId: options.themeId ?? 'clinical-science',
    requestedRoles: options.requestedRoles ?? ['hero'],
    includeContent: false,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
  };
  const facts: CreativeContext['profile']['facts'] = {
    name: options.name,
    brand: options.brand,
    category: options.category ?? 'Skincare',
    summary: options.summary ?? `${options.brand} ${options.name} synthetic product fixture.`,
    ...(options.productType ? { productType: options.productType } : {}),
    benefits: [],
    usps: [],
    ingredients: [],
    claims: [],
    useCases: [],
    evidence: [],
    missingFields: [],
  };
  const profileDigest = designDigest({ brand: options.brand, name: options.name, settings });
  return {
    generationId: options.generationId,
    snapshotDigest: profileDigest,
    profile: {
      id: `prof_${options.generationId}`,
      projectId: `proj_${options.generationId}`,
      productId: `prd_${options.generationId}`,
      version: 1,
      facts,
      provenance: {
        provider: 'baseline',
        modelVersion: 'synthetic-test-fixture',
        promptVersion: 'fixture.v1',
        configurationVersion: 'fixture.v1',
        inputDigest: profileDigest,
        simulated: true,
        createdAt: '2026-12-16T00:00:00Z',
      },
      status: 'approved',
      confirmedAt: '2026-12-16T00:00:00Z',
    },
    visualProfileId: `vp_${options.generationId}`,
    visualFacts: options.visualFacts ?? [],
    approvedFacts: [],
    settings,
  };
}

const fullEvidenceRefs = [
  makeReference({ mediaId: 'ref_front', hashChar: '1', roles: ['FRONT'], sizeBytes: 120_000 }),
  makeReference({ mediaId: 'ref_alt', hashChar: '2', roles: ['ALTERNATE'], sizeBytes: 140_000 }),
  makeReference({ mediaId: 'ref_pack', hashChar: '3', roles: ['PACKAGING'], sizeBytes: 160_000 }),
  makeReference({ mediaId: 'ref_scale', hashChar: '4', roles: ['HUMAN_SCALE'], sizeBytes: 150_000 }),
  makeReference({ mediaId: 'ref_tex', hashChar: '5', roles: ['TEXTURE'], sizeBytes: 130_000 }),
];

const serumBottleProduct = {
  generationId: 'gen_serum_bottle',
  brand: 'Lumiere Lab',
  name: 'Peptide Barrier Serum Bottle',
  productType: 'facial serum bottle',
  visualFacts: [{ factId: 'vf_1', field: 'container' as const, value: 'frosted cobalt pump bottle' }],
};

const moisturizerJarProduct = {
  generationId: 'gen_moisturizer_jar',
  brand: 'Solis Botanics',
  name: 'Ceramide Cloud Moisturizer Jar',
  productType: 'moisturizer jar',
};

const sunscreenTubeProduct = {
  generationId: 'gen_sunscreen_tube',
  brand: 'Nori Derma',
  name: 'Mineral Fluid Sunscreen Tube',
  productType: 'sunscreen tube',
};

const forbiddenFixturePatterns = [
  /Good Molecules/i,
  /amber\s+(?:dropper\s+)?bottle/i,
  /amber\s+glass/i,
  /white\s+dropper\s+cap/i,
  /serum\s+swipe/i,
  /yellow\s+packaging/i,
];

test('DG-DYN-01 supports all six canonical themes with distinct prompts, valid schemas, and consistent product identity', () => {
  assert.equal(CANONICAL_THEME_IDS.length, 6);
  const promptDigests = new Set<string>();
  const planDigests = new Set<string>();

  for (const themeId of CANONICAL_THEME_IDS) {
    const spec = getBaselineThemeSpec(themeId);
    assert.equal(spec.themeId, themeId);

    const context = makeContext({
      ...moisturizerJarProduct,
      generationId: `gen_theme_${themeId.replaceAll('-', '_')}`,
      themeId,
      requestedRoles: ['hero', 'artistic'],
    });

    const prepared = prepareDesignCampaign({
      context,
      references: [fullEvidenceRefs[0], fullEvidenceRefs[1]],
      primaryMediaId: 'ref_front',
      profile: liveFluxProfile,
    });

    assert.equal(prepared.plan.theme.themeId, themeId);
    assert.equal(prepared.slots.length, 2);
    assert.equal(prepared.modelProfileId, 'flux3-klein-int8-convrot-s2-4');
    assert.equal(prepared.modelDigest, liveFluxProfile.modelDigest);
    assert.equal(prepared.workflowDigest, liveFluxProfile.workflowDigest);
    assert.equal(prepared.planningProvenance?.simulated, true);
    assert.equal(prepared.planningProvenance?.provider, 'baseline');

    const heroPrompt = prepared.slots[0].spec.prompt.text;
    assert.match(heroPrompt, /Solis Botanics Ceramide Cloud Moisturizer Jar/);
    assert.match(heroPrompt, new RegExp(`Art direction \\(${themeId}\\)`));
    for (const pattern of forbiddenFixturePatterns) {
      assert.doesNotMatch(heroPrompt, pattern);
    }

    promptDigests.add(prepared.slots[0].spec.prompt.textDigest);
    planDigests.add(prepared.planDigest);
  }

  assert.equal(promptDigests.size, 6);
  assert.equal(planDigests.size, 6);

  assert.throws(() => getBaselineThemeSpec('neon-cyberpunk'), /DESIGN_THEME_UNKNOWN/);
  assert.throws(
    () =>
      prepareDesignCampaign({
        context: {
          ...makeContext({ ...moisturizerJarProduct }),
          settings: {
            ...makeContext({ ...moisturizerJarProduct }).settings,
            themeId: 'invalid-theme' as DesignThemeId,
          },
        },
        references: [fullEvidenceRefs[0]],
        primaryMediaId: 'ref_front',
        profile: liveFluxProfile,
      }),
    /DESIGN_SCHEMA_INVALID/,
  );
});

test('DG-DYN-02 generalizes across serum bottle, moisturizer jar, sunscreen tube, and unshaped product without fixture leakage', () => {
  const cases = [
    { fixture: serumBottleProduct, expectedNoun: 'frosted cobalt pump bottle' },
    { fixture: moisturizerJarProduct, expectedNoun: 'moisturizer jar' },
    { fixture: sunscreenTubeProduct, expectedNoun: 'sunscreen tube' },
    {
      fixture: {
        generationId: 'gen_generic_hydrator',
        brand: 'Aurelia Skin',
        name: 'Velvet Radiance Daily Hydrator',
      },
      expectedNoun: 'skincare product',
    },
  ];

  for (const { fixture, expectedNoun } of cases) {
    const context = makeContext({
      ...fixture,
      themeId: 'sculptural-luxury',
      requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
    });
    const prepared = prepareDesignCampaign({
      context,
      references: fullEvidenceRefs,
      primaryMediaId: 'ref_front',
      profile: liveFluxProfile,
    });

    assert.equal(prepared.slots.length, 5);
    assert.deepEqual(
      prepared.slots.map(slot => slot.effectiveRole),
      ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
    );
    assert.equal(prepared.plan.assets[0].requiredObjects[0].name, expectedNoun);
    assert.equal(prepared.slots[0].spec.inference.seed, DEFAULT_BASE_SEED);
    assert.equal(prepared.slots[4].spec.inference.seed, DEFAULT_BASE_SEED + 4);

    for (const slot of prepared.slots) {
      const { specDigest, ...unsigned } = slot.spec;
      assert.equal(designDigest(unsigned), specDigest);
      assert.match(slot.spec.prompt.text, new RegExp(`${fixture.brand} ${fixture.name}`));
      for (const pattern of forbiddenFixturePatterns) {
        assert.doesNotMatch(slot.spec.prompt.text, pattern);
      }
    }
    assert.equal(new Set(prepared.slots.map(slot => slot.spec.prompt.textDigest)).size, 5);
  }
});

test('DG-DYN-03 handles one-ref, two-ref, hand-free lifestyle, packaging fallback acknowledgment, and missing texture honestly', () => {
  const oneRef = [fullEvidenceRefs[0]];
  const twoRefs = [fullEvidenceRefs[0], fullEvidenceRefs[1]];

  // 1-asset hero with 1 reference
  const singleHero = prepareDesignCampaign({
    context: makeContext({
      ...sunscreenTubeProduct,
      themeId: 'modern-bold',
      requestedRoles: ['hero'],
    }),
    references: oneRef,
    primaryMediaId: 'ref_front',
    profile: liveFluxProfile,
  });
  assert.equal(singleHero.slots.length, 1);
  assert.deepEqual(singleHero.slots[0].bindings.map(b => [b.slot, b.role]), [[1, 'FRONT']]);

  // 2 references bind slots [1, 2] as FRONT + ALTERNATE
  const twoRefHero = prepareDesignCampaign({
    context: makeContext({
      ...sunscreenTubeProduct,
      themeId: 'modern-bold',
      requestedRoles: ['hero'],
    }),
    references: twoRefs,
    primaryMediaId: 'ref_front',
    profile: liveFluxProfile,
  });
  assert.deepEqual(twoRefHero.slots[0].bindings.map(b => [b.slot, b.role]), [
    [1, 'FRONT'],
    [2, 'ALTERNATE'],
  ]);

  // 3-asset collection without HUMAN_SCALE uses hand-free lifestyle
  const threeAsset = prepareDesignCampaign({
    context: makeContext({
      ...moisturizerJarProduct,
      themeId: 'botanical-editorial',
      requestedRoles: ['hero', 'lifestyle', 'artistic'],
    }),
    references: twoRefs,
    primaryMediaId: 'ref_front',
    profile: liveFluxProfile,
  });
  assert.equal(threeAsset.slots.length, 3);
  assert.match(threeAsset.slots[1].spec.prompt.text, /hand-free.*no hands or people/i);

  // 5-asset request without PACKAGING or TEXTURE reports exact FALLBACK and MISSING_TEXTURE
  const fiveRoles: RequestedRole[] = ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'];
  const partialEligibility = evaluateBaselineEligibility({
    requestedRoles: fiveRoles,
    references: twoRefs,
    primaryMediaId: 'ref_front',
    profile: liveFluxProfile,
  });
  assert.equal(partialEligibility.hasIneligible, true);
  assert.deepEqual(partialEligibility.requiredFallbackRoles, ['packaging']);
  assert.deepEqual(partialEligibility.eligibility.assignments[1], {
    requestedRole: 'packaging',
    effectiveRole: 'alternate-hero',
    status: 'FALLBACK',
    reason: 'MISSING_PACKAGING',
  });
  assert.deepEqual(partialEligibility.eligibility.assignments[4], {
    requestedRole: 'texture',
    effectiveRole: null,
    status: 'INELIGIBLE',
    reason: 'MISSING_TEXTURE',
  });
  assert.equal(
    partialEligibility.eligibility.digest,
    designDigest(partialEligibility.eligibility.assignments),
  );

  // Must NOT silently drop ineligible texture role during planning or preparation
  const fiveContext = makeContext({
    ...moisturizerJarProduct,
    themeId: 'clinical-science',
    requestedRoles: fiveRoles,
  });
  assert.throws(
    () =>
      buildBaselineCampaignPlan({
        context: fiveContext,
        eligibility: partialEligibility,
        acknowledgedFallbackRoles: ['packaging'],
      }),
    /DESIGN_ROLE_INELIGIBLE/,
  );

  // Packaging fallback WITHOUT acknowledgment fails closed
  const fourContext = makeContext({
    ...moisturizerJarProduct,
    themeId: 'optical-art',
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
    visualFacts: [{ factId: 'vf_pkg', field: 'packaging', value: 'matte white paper box' }],
  });
  assert.throws(
    () =>
      prepareDesignCampaign({
        context: fourContext,
        references: twoRefs,
        primaryMediaId: 'ref_front',
        profile: liveFluxProfile,
        acknowledgedFallbackRoles: [],
      }),
    /DESIGN_FALLBACK_NOT_ACKNOWLEDGED/,
  );

  // Packaging fallback WITH explicit acknowledgment prepares alternate-hero cleanly and omits packaging visualFact
  const fourWithAck = prepareDesignCampaign({
    context: fourContext,
    references: twoRefs,
    primaryMediaId: 'ref_front',
    profile: liveFluxProfile,
    acknowledgedFallbackRoles: ['packaging'],
  });
  assert.deepEqual(
    fourWithAck.slots.map(slot => [slot.requestedRole, slot.effectiveRole]),
    [
      ['hero', 'hero'],
      ['packaging', 'alternate-hero'],
      ['lifestyle', 'lifestyle'],
      ['artistic', 'artistic'],
    ],
  );
  assert.doesNotMatch(fourWithAck.slots[1].spec.prompt.text, /matte white paper box/);
  assert.ok(fourWithAck.slots[1].bindings.every(binding => binding.role !== 'PACKAGING'));
});

test('DG-DYN-04 preserves honest unclassified and missing-identity semantics without fabricating evidence', () => {
  // Missing identity match (UNKNOWN / MISMATCH / UNUSABLE) -> NO_IDENTITY_REFERENCE
  const unverifiedRefs = [
    makeReference({ mediaId: 'u_1', hashChar: 'a', roles: ['UNCLASSIFIED'], identityMatch: 'UNKNOWN' }),
    makeReference({ mediaId: 'u_2', hashChar: 'b', roles: ['FRONT'], identityMatch: 'MISMATCH' }),
    makeReference({ mediaId: 'u_3', hashChar: 'c', roles: ['FRONT'], identityMatch: 'MATCH', quality: 'UNUSABLE' }),
  ];
  const noIdentity = evaluateBaselineEligibility({
    requestedRoles: ['hero', 'lifestyle', 'texture'],
    references: unverifiedRefs,
    primaryMediaId: 'u_1',
    profile: liveFluxProfile,
  });
  assert.equal(noIdentity.hasIneligible, true);
  assert.equal(noIdentity.usableReferenceCount, 0);
  for (const assignment of noIdentity.eligibility.assignments) {
    assert.equal(assignment.status, 'INELIGIBLE');
    assert.equal(assignment.reason, 'NO_IDENTITY_REFERENCE');
  }

  // Identity-matched UNCLASSIFIED references: slot 1 stays UNCLASSIFIED (never relabeled FRONT),
  // and slot 2 does NOT bind a second UNCLASSIFIED upload
  const unclassifiedMatchRefs = [
    makeReference({ mediaId: 'uc_1', hashChar: 'd', roles: ['UNCLASSIFIED'], identityMatch: 'MATCH' }),
    makeReference({ mediaId: 'uc_2', hashChar: 'e', roles: ['UNCLASSIFIED'], identityMatch: 'MATCH' }),
  ];
  const preparedUnclassified = prepareDesignCampaign({
    context: makeContext({
      ...sunscreenTubeProduct,
      themeId: 'abstract-liquid',
      requestedRoles: ['hero', 'artistic'],
    }),
    references: unclassifiedMatchRefs,
    primaryMediaId: 'uc_1',
    profile: liveFluxProfile,
  });
  assert.deepEqual(preparedUnclassified.slots[0].bindings.map(b => [b.slot, b.role]), [[1, 'UNCLASSIFIED']]);
  assert.equal(preparedUnclassified.slots[0].bindings.length, 1);

  // 3-asset collection with valid TEXTURE evidence succeeds
  const threeWithTexture = prepareDesignCampaign({
    context: makeContext({
      ...serumBottleProduct,
      themeId: 'clinical-science',
      requestedRoles: ['hero', 'lifestyle', 'texture'],
    }),
    references: [fullEvidenceRefs[0], fullEvidenceRefs[4]],
    primaryMediaId: 'ref_front',
    profile: liveFluxProfile,
  });
  assert.equal(threeWithTexture.slots.length, 3);
  assert.deepEqual(threeWithTexture.slots[2].bindings.map(b => [b.slot, b.role]), [
    [1, 'FRONT'],
    [2, 'TEXTURE'],
  ]);
});

test('DG-DYN-05 enforces product schema, sampling, byte limits, prompt limits, digest integrity, and determinism', () => {
  const validContext = makeContext({
    ...serumBottleProduct,
    themeId: 'clinical-science',
    requestedRoles: ['hero', 'artistic'],
  });

  // Determinism across repeated runs
  const first = prepareDesignCampaign({
    context: validContext,
    references: [fullEvidenceRefs[0], fullEvidenceRefs[1]],
    primaryMediaId: 'ref_front',
    profile: liveFluxProfile,
  });
  const second = prepareDesignCampaign({
    context: validContext,
    references: [fullEvidenceRefs[1], fullEvidenceRefs[0]],
    primaryMediaId: 'ref_front',
    profile: liveFluxProfile,
  });
  assert.deepEqual(first, second);
  assert.equal(first.preparationDigest, second.preparationDigest);
  assert.equal(first.eligibility.digest, second.eligibility.digest);

  // External CampaignPlan passthrough (future LLM replacement seam)
  const fromExternalPlan = prepareDesignCampaign({
    context: validContext,
    plan: first.plan,
    references: [fullEvidenceRefs[0], fullEvidenceRefs[1]],
    primaryMediaId: 'ref_front',
    profile: liveFluxProfile,
  });
  assert.equal(fromExternalPlan.planningProvenance, null);
  assert.deepEqual(fromExternalPlan.slots, first.slots);

  // Invalid product metadata (unapproved draft profile) rejected
  const draftContext = structuredClone(validContext);
  (draftContext.profile as { status: string }).status = 'draft';
  assert.throws(
    () =>
      prepareDesignCampaign({
        context: draftContext,
        references: [fullEvidenceRefs[0]],
        primaryMediaId: 'ref_front',
        profile: liveFluxProfile,
      }),
    /DESIGN_SCHEMA_INVALID/,
  );

  // Unsupported sampling settings and unsupported size rejected
  assert.throws(
    () =>
      prepareDesignCampaign({
        context: validContext,
        references: [fullEvidenceRefs[0]],
        primaryMediaId: 'ref_front',
        profile: liveFluxProfile,
        sampling: { ...DEFAULT_FLUX_SAMPLING, steps: 0 },
      }),
    /DESIGN_INFERENCE_INVALID/,
  );
  assert.throws(
    () =>
      prepareDesignCampaign({
        context: validContext,
        references: [fullEvidenceRefs[0]],
        primaryMediaId: 'ref_front',
        profile: liveFluxProfile,
        size: { width: 768, height: 768 },
      }),
    /DESIGN_INFERENCE_INVALID/,
  );

  // Reference byte limit violations -> WORKER_CAPABILITY ineligibility
  const oversizedRefs = [
    makeReference({
      mediaId: 'big_1',
      hashChar: 'f',
      roles: ['FRONT'],
      sizeBytes: liveFluxProfile.maxReferenceBytes + 1,
    }),
  ];
  const oversizedElig = evaluateBaselineEligibility({
    requestedRoles: ['hero'],
    references: oversizedRefs,
    primaryMediaId: 'big_1',
    profile: liveFluxProfile,
  });
  assert.equal(oversizedElig.eligibility.assignments[0].status, 'INELIGIBLE');
  assert.equal(oversizedElig.eligibility.assignments[0].reason, 'WORKER_CAPABILITY');

  // Prompt UTF-8 byte limit violation rejected by compiler
  assert.throws(
    () =>
      prepareDesignCampaign({
        context: validContext,
        references: [fullEvidenceRefs[0]],
        primaryMediaId: 'ref_front',
        profile: { ...liveFluxProfile, maxPromptBytes: 40 },
      }),
    /DESIGN_PROMPT_LIMIT/,
  );

  // Tampered eligibility digest rejected by planner
  const validElig = evaluateBaselineEligibility({
    requestedRoles: ['hero', 'artistic'],
    references: [fullEvidenceRefs[0]],
    primaryMediaId: 'ref_front',
    profile: liveFluxProfile,
  });
  assert.throws(
    () =>
      buildBaselineCampaignPlan({
        context: validContext,
        eligibility: {
          digest: hexHash('0'),
          assignments: [...validElig.eligibility.assignments],
        },
        acknowledgedFallbackRoles: [],
      }),
    /DESIGN_ELIGIBILITY_DIGEST_MISMATCH/,
  );
});
