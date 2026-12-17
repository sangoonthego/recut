import assert from 'node:assert/strict';
import { test } from 'node:test';
import fluxProfileDoc from '../design-worker/flux3-int8-convrot-profile.json';
import {
  evaluateBaselineEligibility,
  resolveAssetCreativeDirection,
  type CampaignPlan,
  type CreativeContext,
  type ReferenceRole,
  type RequestedRole,
} from '../src/design-generation/baseline-planner';
import {
  CANONICAL_THEME_IDS,
  getBaselineThemeProfile,
  getBaselineThemeSpec,
  type DesignThemeId,
  type EffectiveRole,
} from '../src/design-generation/baseline-themes';
import { designDigest, validateDesign, type WorkerProfile } from '../src/design-generation/contract';
import {
  buildAdaptiveAssetSpec,
  deriveProductSubject,
} from '../src/design-generation/planning/adaptive-role-policy';
import { prepareDesignCampaign } from '../src/design-generation/prepare-campaign';
import type { AvailableReference } from '../src/design-generation/references';
import {
  getThemeVisualDna,
  listThemeVisualDna,
  toContractThemeSpec,
} from '../src/design-generation/theme-dna';

const liveProfile = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');

function makeRef(options: {
  mediaId: string;
  hashChar: string;
  roles: ReferenceRole[];
  identityMatch?: 'MATCH' | 'UNKNOWN' | 'MISMATCH';
  quality?: 'USABLE' | 'LIMITED' | 'UNUSABLE';
}): AvailableReference {
  const sha256 = options.hashChar.repeat(64);
  return {
    derivativeAssetId: `drv_${options.mediaId}`,
    derivativeSha256: sha256,
    sizeBytes: 150_000,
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
  themeId: DesignThemeId;
  requestedRoles: RequestedRole[];
  visualFacts?: CreativeContext['visualFacts'];
}): CreativeContext {
  const settings: CreativeContext['settings'] = {
    themeId: options.themeId,
    requestedRoles: options.requestedRoles,
    includeContent: false,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
  };
  const digest = designDigest({ brand: options.brand, name: options.name, settings });
  return {
    generationId: options.generationId,
    snapshotDigest: digest,
    profile: {
      id: `prof_${options.generationId}`,
      projectId: 'proj_p01',
      productId: `prd_${options.generationId}`,
      version: 1,
      facts: {
        brand: options.brand,
        name: options.name,
        category: options.category ?? 'Skincare',
        ...(options.productType ? { productType: options.productType } : {}),
        summary: `${options.brand} ${options.name} synthetic P01 fixture.`,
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
        modelVersion: 'p01-test-fixture',
        promptVersion: 'v1',
        configurationVersion: 'v1',
        inputDigest: digest,
        simulated: true,
        createdAt: '2026-12-17T00:00:00Z',
      },
      status: 'approved',
      confirmedAt: '2026-12-17T00:00:00Z',
    },
    visualProfileId: `vp_${options.generationId}`,
    visualFacts: options.visualFacts ?? [],
    approvedFacts: [],
    settings,
  };
}

test('DG-P01-THEME-01 separates Theme Visual DNA from fixed scenes across all six canonical themes', () => {
  const allDna = listThemeVisualDna();
  assert.deepEqual(
    allDna.map((item) => item.themeId),
    [...CANONICAL_THEME_IDS],
  );

  const expectedDisplayNames: Record<DesignThemeId, { vi: string; en: string }> = {
    'sculptural-luxury': { vi: 'Sang trọng nghệ thuật', en: 'Sculptural Luxury' },
    'optical-art': { vi: 'Nghệ thuật quang học', en: 'Optical Art' },
    'botanical-editorial': { vi: 'Cảm hứng thiên nhiên', en: 'Botanical Editorial' },
    'abstract-liquid': { vi: 'Chất lỏng trừu tượng', en: 'Abstract Liquid' },
    'clinical-science': { vi: 'Khoa học hiện đại', en: 'Clinical Science' },
    'modern-bold': { vi: 'Hiện đại phá cách', en: 'Modern Bold' },
  };

  const forbiddenSharedScenePatterns = [
    /laboratory tabletop/i,
    /borosilicate lab glass/i,
    /mirror-table/i,
    /deep dark-field stage/i,
    /centered monumental framing/i,
    /architectural framing arches/i,
    /amber gel/i,
    /serum spheres/i,
    /Good Molecules/i,
    /cloudinary|openai|gemini|anthropic|qwen|groq/i,
  ];

  const visualLanguages = new Set<string>();
  const moods = new Set<string>();
  const lightingChars = new Set<string>();
  const compositionPrinciples = new Set<string>();

  for (const dna of allDna) {
    // Determinism & canonical names
    assert.deepEqual(dna, getThemeVisualDna(dna.themeId));
    assert.equal(dna.displayName, expectedDisplayNames[dna.themeId].vi);
    assert.equal(dna.englishName, expectedDisplayNames[dna.themeId].en);
    assert.match(dna.colorHarmony.productPrecedence, /precedence over theme palette/i);

    // Contract projection remains schema-valid and matches getBaselineThemeSpec
    const projected = toContractThemeSpec(dna);
    assert.deepEqual(projected, getBaselineThemeSpec(dna.themeId));
    assert.deepEqual(getBaselineThemeProfile(dna.themeId).dna, dna);

    // Distinct aesthetic dimensions
    visualLanguages.add(dna.visualLanguage);
    moods.add(dna.mood);
    lightingChars.add(dna.lightingCharacter);
    compositionPrinciples.add(dna.compositionPrinciples);

    // No shared scene mandates, vendor names, or product-specific leaks
    const serialized = JSON.stringify(dna);
    for (const pattern of forbiddenSharedScenePatterns) {
      assert.doesNotMatch(serialized, pattern, `theme ${dna.themeId} leaked forbidden pattern ${pattern}`);
    }
  }

  assert.equal(visualLanguages.size, 6);
  assert.equal(moods.size, 6);
  assert.equal(lightingChars.size, 6);
  assert.equal(compositionPrinciples.size, 6);

  // Clinical Science regression case: every effective role gets distinct asset-level direction
  const clinicalDna = getThemeVisualDna('clinical-science');
  const roles: EffectiveRole[] = ['hero', 'alternate-hero', 'lifestyle', 'artistic', 'packaging', 'texture'];
  const directions = roles.map((effectiveRole) =>
    resolveAssetCreativeDirection({
      effectiveRole,
      theme: clinicalDna,
      singleReferenceOnly: true,
      hasHumanScale: false,
      packagingInsidePrimaryOnly: false,
    }),
  );

  assert.equal(new Set(directions.map((d) => d.environment)).size, roles.length);
  assert.equal(new Set(directions.map((d) => d.cameraAngle)).size, roles.length);
  assert.equal(new Set(directions.map((d) => d.composition)).size, roles.length);
  assert.equal(new Set(directions.map((d) => d.lightingArrangement)).size, roles.length);

  const lifestyleDir = directions.find((d) => d.semanticRole === 'lifestyle')!;
  assert.match(lifestyleDir.environment, /bathroom vanity/i);
  assert.doesNotMatch(lifestyleDir.environment, /laboratory/i);
  assert.equal(lifestyleDir.props.length, 0);

  const heroDir = directions.find((d) => d.semanticRole === 'hero')!;
  const altHeroDir = directions.find((d) => d.semanticRole === 'alternate-hero')!;
  assert.notEqual(heroDir.environment, altHeroDir.environment);
  assert.notEqual(heroDir.cameraAngle, altHeroDir.cameraAngle);
  assert.notEqual(heroDir.composition, altHeroDir.composition);
});

test('DG-P01-COMPAT-01 supports provider-neutral external CampaignPlans and custom asset directions seamlessly', () => {
  const refs = [
    makeRef({ mediaId: 'ref_primary', hashChar: '1', roles: ['FRONT'] }),
    makeRef({ mediaId: 'ref_alt', hashChar: '2', roles: ['ALTERNATE'] }),
  ];
  const context = makeContext({
    generationId: 'gen_external_plan_p01',
    brand: 'Vela Derma',
    name: 'Hydra Calm Gel Cleanser Pump',
    productType: 'pump bottle',
    themeId: 'clinical-science',
    requestedRoles: ['hero', 'lifestyle', 'artistic'],
  });
  const dna = getThemeVisualDna('clinical-science');

  // Simulate an external LLM Campaign Planner producing a contract-valid CampaignPlan from ThemeVisualDna
  const externalPlan: CampaignPlan = {
    generationId: context.generationId,
    concept: 'External provider clinical clarity campaign anchored on authentic daily skincare use.',
    theme: toContractThemeSpec(dna),
    assets: [
      {
        slotId: 'hero',
        requestedRole: 'hero',
        effectiveRole: 'hero',
        scene: 'Stage one pump container upright on a sunlit white ceramic pedestal with soft architectural shadow.',
        framing: 'Eye-level clean commercial hero composition',
        lighting: 'Neutral clinical studio key with gentle rim separation',
        requiredObjects: [{ name: 'pump container', count: 1 }],
        props: [],
        preferredReferences: ['FRONT', 'ALTERNATE'],
        requiredReferences: ['FRONT'],
      },
      {
        slotId: 'lifestyle',
        requestedRole: 'lifestyle',
        effectiveRole: 'lifestyle',
        scene: 'Place one pump container beside a folded white cotton towel on a bright sink ledge with no hands or people.',
        framing: 'Medium hand-free bathroom counter angle with shallow depth',
        lighting: 'Soft morning window daylight',
        requiredObjects: [{ name: 'pump container', count: 1 }],
        props: ['folded white cotton towel'],
        preferredReferences: ['ALTERNATE', 'FRONT'],
        requiredReferences: ['FRONT'],
      },
      {
        slotId: 'artistic',
        requestedRole: 'artistic',
        effectiveRole: 'artistic',
        scene: 'Frame one pump container with crisp geometric glass refraction bands across a cool alabaster wall.',
        framing: 'Diagonal low-angle graphic close-up',
        lighting: 'Directional cool beam through clear architectural glass',
        requiredObjects: [{ name: 'pump container', count: 1 }],
        props: [],
        preferredReferences: ['ALTERNATE', 'FRONT'],
        requiredReferences: ['FRONT'],
      },
    ],
  };

  const prepared = prepareDesignCampaign({
    context,
    plan: externalPlan,
    references: refs,
    primaryMediaId: 'ref_primary',
    profile: liveProfile,
  });

  assert.equal(prepared.planningProvenance, null);
  assert.equal(prepared.slots.length, 3);
  assert.equal(new Set(prepared.slots.map((slot) => slot.spec.prompt.textDigest)).size, 3);
  for (const slot of prepared.slots) {
    assert.ok(Buffer.byteLength(slot.spec.prompt.text, 'utf8') <= liveProfile.maxPromptBytes);
    const { specDigest, ...unsigned } = slot.spec;
    assert.equal(designDigest(unsigned), specDigest);
    assert.match(slot.spec.prompt.text, /apply to environment and lighting only; keep confirmed product colors unchanged/i);
  }

  // Verify custom AssetCreativeDirection cleanly overrides scene without modifying ThemeVisualDna
  const customSpec = buildAdaptiveAssetSpec({
    requestedRole: 'artistic',
    effectiveRole: 'artistic',
    subject: deriveProductSubject(context),
    theme: dna,
    availableRoles: new Set(['FRONT']),
    direction: {
      semanticRole: 'artistic',
      creativeObjective: 'Custom direction test',
      environment: 'a sunlit matte limestone alcove',
      shotScale: 'Close editorial crop',
      cameraAngle: 'Low dramatic angle',
      composition: 'Rule-of-thirds silhouette',
      lightingArrangement: 'Crisp raking daylight',
      props: [],
      productPresentation: 'as a sculptural focal silhouette',
    },
  });
  assert.match(customSpec.scene, /sunlit matte limestone alcove/);
  assert.equal(getThemeVisualDna('clinical-science').themeId, 'clinical-science');
});

test('DG-P01-GEN-01 generalizes across 5 Beauty/Skincare container types, all 6 themes, and color precedence', () => {
  const products = [
    { brand: 'Aura Lab', name: 'Niacinamide Glow Serum Bottle', category: 'Skincare' as const, productType: 'serum bottle' },
    { brand: 'Solis Derma', name: 'Invisible UV Sunscreen Tube', category: 'Skincare' as const, productType: 'sunscreen tube' },
    { brand: 'Kora Botanics', name: 'Ceramide Barrier Moisturizer Jar', category: 'Skincare' as const, productType: 'moisturizer jar' },
    { brand: 'Pure Form', name: 'Amino Gentle Cleanser Pump', category: 'Skincare' as const, productType: 'pump bottle' },
    { brand: 'Lune Beauty', name: 'Silk Veil Pressed Powder Compact', category: 'Cosmetics' as const, productType: 'cosmetic compact' },
  ];

  const singleFront = makeRef({ mediaId: 'ref_1', hashChar: 'a', roles: ['FRONT'] });
  const limitedUnclassified = makeRef({
    mediaId: 'ref_u',
    hashChar: 'b',
    roles: ['UNCLASSIFIED'],
    quality: 'LIMITED',
  });

  for (const [idx, product] of products.entries()) {
    const themeId = CANONICAL_THEME_IDS[idx % CANONICAL_THEME_IDS.length]!;
    const context = makeContext({
      generationId: `gen_p01_${idx}`,
      ...product,
      themeId,
      requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
      visualFacts: [
        { factId: 'vf_color', field: 'colors', value: 'matte terracotta coral body with crisp white typography' },
      ],
    });

    const prepared = prepareDesignCampaign({
      context,
      references: [singleFront],
      primaryMediaId: 'ref_1',
      profile: liveProfile,
      acknowledgedFallbackRoles: ['packaging'],
    });

    assert.equal(prepared.slots.length, 4);
    assert.equal(new Set(prepared.slots.map((s) => s.spec.prompt.textDigest)).size, 4);
    for (const slot of prepared.slots) {
      assert.match(slot.spec.prompt.text, /matte terracotta coral body with crisp white typography/);
      assert.match(slot.spec.prompt.text, /keep confirmed product colors unchanged/i);
      assert.doesNotMatch(slot.spec.prompt.text, /Good Molecules|amber glass|dropper cap/i);
      assert.ok(Buffer.byteLength(slot.spec.prompt.text, 'utf8') <= liveProfile.maxPromptBytes);
    }
  }

  // Unclassified limited-quality single ref still supports hero/lifestyle/artistic without fabricating texture/packaging
  const evalUnclassified = evaluateBaselineEligibility({
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
    references: [limitedUnclassified],
    primaryMediaId: 'ref_u',
    profile: liveProfile,
  });
  assert.equal(evalUnclassified.eligibility.assignments[0].status, 'ELIGIBLE');
  assert.equal(evalUnclassified.eligibility.assignments[1].status, 'FALLBACK');
  assert.equal(evalUnclassified.eligibility.assignments[4].status, 'INELIGIBLE');
  assert.ok(evalUnclassified.advisories.some((a) => a.code === 'LIMITED_REFERENCE_QUALITY'));
});
