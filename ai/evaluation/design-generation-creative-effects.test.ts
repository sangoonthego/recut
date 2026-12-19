import assert from 'node:assert/strict';
import test from 'node:test';
import fluxProfileDoc from '../design-worker/flux3-int8-convrot-profile.json';
import {
  COMPILER_IMPLEMENTATION_FINGERPRINT,
  COMPILER_V2_VERSION,
  compileImagePromptWithTrace,
} from '../src/design-generation/compiler';
import { designDigest, validateDesign, type WorkerProfile } from '../src/design-generation/contract';
import {
  COMPILER_V2_2_EFFECTS_FINGERPRINT,
  COMPILER_V2_2_EFFECTS_VERSION,
  CANONICAL_EFFECT_FAMILIES,
  CANONICAL_VISUAL_TREATMENTS,
  CREATIVE_EFFECT_TAXONOMY,
  compileImagePromptV22WithEffects,
  evaluateExtendedCampaignDiversity,
  inferProductCategoryHint,
  planCampaignArtDirection,
  prepareDesignCampaignWithCreativeEffects,
  repairArtDirectionPlans,
  validateCampaignArtDirection,
  type CreativeEffectsOptions,
  type ExternalArtDirectionProposal,
} from '../src/design-generation/creative-effects';
import type { CreativeContext, RequestedRole } from '../src/design-generation/baseline-planner';
import { prepareDesignCampaign } from '../src/design-generation/prepare-campaign';
import type { AvailableReference } from '../src/design-generation/references';
import { CANONICAL_THEME_IDS, getThemeVisualDna, type DesignThemeId } from '../src/design-generation/theme-dna';

const LIVE_PROFILE = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');

function hexHash(seed: string): string {
  let out = '';
  for (let i = 0; i < 64; i += 1) {
    const code = (seed.charCodeAt(i % seed.length) + i * 17) % 16;
    out += code.toString(16);
  }
  return out;
}

function makeRef(
  mediaId: string,
  role: AvailableReference['metadata']['roles'][number],
  seed = mediaId,
): AvailableReference {
  const digest = hexHash(seed);
  return {
    derivativeAssetId: `deriv_${mediaId}`,
    derivativeSha256: digest,
    sizeBytes: 320_000,
    metadata: {
      mediaId,
      sha256: digest,
      roles: [role],
      quality: 'USABLE',
      identityMatch: 'MATCH',
      evidence: [],
    },
  };
}

interface FixtureProductConfig {
  readonly brand: string;
  readonly name: string;
  readonly category: 'Skincare' | 'Cosmetics';
  readonly productType: string;
  readonly container: string;
  readonly themeId: DesignThemeId;
  readonly requestedRoles: readonly RequestedRole[];
  readonly visualFacts?: readonly { factId: string; field: 'container' | 'label' | 'packaging' | 'cap' | 'materials' | 'colors'; value: string }[];
}

function makeContext(cfg: FixtureProductConfig): CreativeContext {
  const id = `gen_${cfg.themeId}_${cfg.productType.replace(/\s+/g, '_')}`;
  const settings: CreativeContext['settings'] = {
    themeId: cfg.themeId,
    requestedRoles: [...cfg.requestedRoles],
    includeContent: false,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
  };
  const digest = designDigest({ id, brand: cfg.brand, name: cfg.name, settings });
  return {
    generationId: id,
    snapshotDigest: digest,
    profile: {
      id: `prof_${id}`,
      projectId: 'proj_ce01',
      productId: `prd_${id}`,
      version: 1,
      facts: {
        brand: cfg.brand,
        name: cfg.name,
        category: cfg.category,
        productType: cfg.productType,
        summary: `${cfg.brand} ${cfg.name} ${cfg.productType}`,
        benefits: ['hydration'],
        usps: ['gentle daily care'],
        ingredients: [],
        claims: [],
        useCases: ['daily skincare'],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'baseline',
        modelVersion: 'creative-effects-fixture',
        promptVersion: 'v1',
        configurationVersion: 'v1',
        inputDigest: digest,
        simulated: true,
        createdAt: '2026-12-19T00:00:00Z',
      },
      status: 'approved',
      confirmedAt: '2026-12-19T00:00:00Z',
    },
    visualProfileId: `vp_${id}`,
    visualFacts: cfg.visualFacts
      ? [...cfg.visualFacts]
      : [{ factId: 'vf_container', field: 'container', value: cfg.container }],
    approvedFacts: [],
    settings,
  };
}

const SIX_PRODUCT_FIXTURES: readonly FixtureProductConfig[] = [
  {
    brand: 'Aurelia Lab',
    name: 'Hydra Calm Dropper',
    category: 'Skincare',
    productType: 'serum',
    container: 'frosted glass dropper bottle',
    themeId: 'clinical-science',
    requestedRoles: ['hero', 'lifestyle', 'artistic'],
  },
  {
    brand: 'Helios Derm',
    name: 'Daily Defense Fluid',
    category: 'Skincare',
    productType: 'sunscreen',
    container: 'matte white and coral squeeze tube',
    themeId: 'optical-art',
    requestedRoles: ['hero', 'lifestyle', 'artistic'],
  },
  {
    brand: 'Maison Velours',
    name: 'Barrier Rich Cream',
    category: 'Skincare',
    productType: 'moisturizer',
    container: 'heavyweight frosted glass moisturizer jar',
    themeId: 'sculptural-luxury',
    requestedRoles: ['hero', 'lifestyle', 'artistic'],
  },
  {
    brand: 'Nordic Balm',
    name: 'Classic Protective Tin',
    category: 'Skincare',
    productType: 'moisturizer',
    container: 'flat round cobalt aluminum tin',
    themeId: 'botanical-editorial',
    requestedRoles: ['hero', 'lifestyle', 'artistic'],
  },
  {
    brand: 'PureFlow Skin',
    name: 'Gentle Foaming Wash',
    category: 'Skincare',
    productType: 'cleanser',
    container: 'translucent amber pump bottle',
    themeId: 'abstract-liquid',
    requestedRoles: ['hero', 'lifestyle', 'artistic'],
  },
  {
    brand: 'Chroma Atelier',
    name: 'Velvet Pressed Powder',
    category: 'Cosmetics',
    productType: 'cosmetic compact',
    container: 'sleek square matte-black cosmetic compact',
    themeId: 'modern-bold',
    requestedRoles: ['hero', 'lifestyle', 'artistic'],
  },
];

// ============================================================================
// AMENDMENT SECTION 7 — 12 NAMED ACCEPTANCE TESTS (Selective Visual Treatment)
// ============================================================================

test('AMD-01: valid five-role campaign mixes effect-free and effects-enabled assets cleanly', () => {
  const ctx = makeContext({
    brand: 'Helios Derm',
    name: 'Daily Defense Fluid',
    category: 'Skincare',
    productType: 'sunscreen',
    container: 'matte white squeeze tube',
    themeId: 'optical-art',
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
  });
  const refs = [
    makeRef('m_front', 'FRONT'),
    makeRef('m_pack', 'PACKAGING'),
    makeRef('m_tex', 'TEXTURE'),
  ];
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_front',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });

  assert.equal(prepared.effectsLayerActive, true);
  assert.equal(prepared.artDirectionValidation?.valid, true);
  const div = prepared.artDirectionValidation!.extendedDiversity;
  assert.equal(div.hasMixedEffectModes, true);
  assert.ok(div.effectFreeAssetCount >= 3, `expected >=3 effect-free slots, got ${div.effectFreeAssetCount}`);
  assert.ok(div.effectsEnabledAssetCount >= 1, `expected >=1 effects-enabled slot, got ${div.effectsEnabledAssetCount}`);

  const bySlot = new Map(prepared.artDirectionPlans.map(p => [p.slotId, p]));
  assert.equal(bySlot.get('hero')?.visualTreatment, 'CREATIVE_EDITORIAL');
  assert.equal(bySlot.get('hero')?.effectMode, 'NONE');
  assert.equal(bySlot.get('packaging')?.visualTreatment, 'CLEAN_COMMERCIAL');
  assert.equal(bySlot.get('packaging')?.effectMode, 'NONE');
  assert.equal(bySlot.get('lifestyle')?.visualTreatment, 'NATURAL_LIFESTYLE');
  assert.equal(bySlot.get('lifestyle')?.effectMode, 'NONE');
  assert.equal(bySlot.get('texture')?.visualTreatment, 'MACRO_SENSORY');
  assert.equal(bySlot.get('texture')?.effectMode, 'NONE');
  assert.equal(bySlot.get('artistic')?.effectMode, 'DOMINANT');
  assert.ok(bySlot.get('artistic')?.effectsPlan.primaryEffect !== null);
});

test('AMD-02: high-intensity (CINEMATIC) editorial art can contain zero visual effects (effectMode=NONE)', () => {
  const ctx = makeContext(SIX_PRODUCT_FIXTURES[2]);
  const refs = [makeRef('m_jar_front', 'FRONT')];
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_jar_front',
    profile: LIVE_PROFILE,
    creativeEffects: {
      enabled: true,
      preferredTreatmentBySlot: { artistic: 'CREATIVE_EDITORIAL' },
      preferredIntensityBySlot: { artistic: 'CINEMATIC' },
      preferredEffectModeBySlot: { artistic: 'NONE' },
    },
  });

  const artistic = prepared.slots.find(s => s.slotId === 'artistic')!;
  assert.equal(artistic.artDirection?.visualTreatment, 'CREATIVE_EDITORIAL');
  assert.equal(artistic.artDirection?.artisticIntensity, 'CINEMATIC');
  assert.equal(artistic.artDirection?.effectMode, 'NONE');
  assert.equal(artistic.artDirection?.effectsPlan.primaryEffect, null);
  assert.equal(artistic.effectsCompilationTrace?.active, false);
  assert.doesNotMatch(artistic.spec.prompt.text, /Creative effect \(/);
});

test('AMD-03: cinematic effects are NOT automatically applied to every semantic role', () => {
  const ctx = makeContext(SIX_PRODUCT_FIXTURES[0]);
  const refs = [makeRef('m_serum_front', 'FRONT')];
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_serum_front',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });

  const hero = prepared.artDirectionPlans.find(p => p.slotId === 'hero')!;
  const lifestyle = prepared.artDirectionPlans.find(p => p.slotId === 'lifestyle')!;
  const artistic = prepared.artDirectionPlans.find(p => p.slotId === 'artistic')!;
  assert.equal(hero.effectMode, 'NONE');
  assert.equal(lifestyle.effectMode, 'NONE');
  assert.equal(artistic.effectMode, 'DOMINANT');
});

test('AMD-04: different visual treatments share the exact same ThemeVisualDna cleanly', () => {
  const ctx = makeContext({
    ...SIX_PRODUCT_FIXTURES[2],
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
  });
  const refs = [makeRef('m_f', 'FRONT'), makeRef('m_p', 'PACKAGING')];
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_f',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });

  const treatments = new Set(prepared.artDirectionPlans.map(p => p.visualTreatment));
  const themes = new Set(prepared.artDirectionPlans.map(p => p.themeId));
  assert.ok(treatments.size >= 4, `expected >=4 distinct treatments, got ${treatments.size}`);
  assert.deepEqual([...themes], ['sculptural-luxury']);
  assert.equal(prepared.artDirectionValidation?.extendedDiversity.themeCohesionPreserved, true);
});

test('AMD-05: the same semantic role supports multiple different compatible visual treatments', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[1], requestedRoles: ['hero'] });
  const refs = [makeRef('m_tube', 'FRONT')];

  const cleanHero = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_tube',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true, preferredTreatmentBySlot: { hero: 'CLEAN_COMMERCIAL' } },
  });
  const editorialHero = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_tube',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true, preferredTreatmentBySlot: { hero: 'CREATIVE_EDITORIAL' } },
  });
  const cinematicHero = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_tube',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true, preferredTreatmentBySlot: { hero: 'CINEMATIC_EFFECTS' } },
  });

  assert.equal(cleanHero.artDirectionPlans[0].visualTreatment, 'CLEAN_COMMERCIAL');
  assert.equal(cleanHero.artDirectionPlans[0].effectMode, 'NONE');
  assert.equal(editorialHero.artDirectionPlans[0].visualTreatment, 'CREATIVE_EDITORIAL');
  assert.equal(editorialHero.artDirectionPlans[0].effectMode, 'NONE');
  assert.equal(cinematicHero.artDirectionPlans[0].visualTreatment, 'CINEMATIC_EFFECTS');
  assert.equal(cinematicHero.artDirectionPlans[0].effectMode, 'DOMINANT');
});

test('AMD-06: explicit user restrictions override treatment and effect preferences without liquid substitution', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[4], requestedRoles: ['hero', 'artistic'] }); // abstract-liquid
  const refs = [makeRef('m_pump', 'FRONT')];

  const dryCampaign = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_pump',
    profile: LIVE_PROFILE,
    userIntent: { explicitRestrictions: ['no water droplets'] },
    creativeEffects: { enabled: true },
  });
  const artistic = dryCampaign.slots.find(s => s.slotId === 'artistic')!;
  const primary = artistic.artDirection!.effectsPlan.primaryEffect;
  if (primary) {
    assert.ok(!primary.restrictionTags.includes('water'), 'water-tagged effect must never be chosen under no water droplets');
    assert.doesNotMatch(primary.visualMechanism, /\b(?:water|liquid|droplet|splash|fluid)\b/i);
  }
  assert.match(artistic.spec.prompt.text, /no water droplets/i);

  // Explicit "no visual effects" overrides preferred CINEMATIC_EFFECTS
  const noFxCampaign = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_pump',
    profile: LIVE_PROFILE,
    userIntent: { explicitRestrictions: ['no visual effects'] },
    creativeEffects: {
      enabled: true,
      preferredTreatmentBySlot: { artistic: 'CINEMATIC_EFFECTS' },
      preferredEffectModeBySlot: { artistic: 'DOMINANT' },
    },
  });
  for (const slot of noFxCampaign.slots) {
    assert.equal(slot.artDirection?.effectMode, 'NONE');
    assert.equal(slot.effectsCompilationTrace?.active, false);
  }
});

test('AMD-07: missing texture evidence does not trigger fabricated sensory content or MACRO_SENSORY', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[2], requestedRoles: ['hero', 'artistic'] });
  const refs = [makeRef('m_jar', 'FRONT')];
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_jar',
    profile: LIVE_PROFILE,
    creativeEffects: {
      enabled: true,
      preferredTreatmentBySlot: { hero: 'MACRO_SENSORY' },
    },
  });
  assert.equal(prepared.artDirectionPlans[0].visualTreatment, 'CREATIVE_EDITORIAL');
  for (const slot of prepared.slots) {
    assert.equal(slot.artDirection?.effectsPlan.productProtection.noFabricatedTexture, true);
    assert.match(slot.spec.prompt.text, /Add no invented formula swatch/i);
  }
});

test('AMD-08: campaign Theme Visual DNA cohesion survives treatment diversity', () => {
  const ctx = makeContext({
    ...SIX_PRODUCT_FIXTURES[5],
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
  });
  const refs = [makeRef('m_c_f', 'FRONT'), makeRef('m_c_p', 'PACKAGING')];
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_c_f',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });
  const div = prepared.artDirectionValidation!.extendedDiversity;
  assert.equal(div.themeCohesionPreserved, true);
  assert.ok(div.uniqueVisualTreatments >= 4);
  for (const slot of prepared.slots) {
    assert.match(slot.spec.prompt.text, /Art direction \(modern-bold\)/);
  }
});

test('AMD-09: intentional campaign consistency is respected without forcing artificial treatment diversity', () => {
  const ctx = makeContext(SIX_PRODUCT_FIXTURES[3]);
  const refs = [makeRef('m_tin', 'FRONT')];
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_tin',
    profile: LIVE_PROFILE,
    userIntent: {
      intentionalConsistency: true,
      consistentEnvironmentCue: 'warm matte plaster gallery plinth',
    },
    creativeEffects: { enabled: true },
  });
  const div = prepared.artDirectionValidation!.extendedDiversity;
  assert.equal(div.intentionalConsistencyApplied, true);
  assert.equal(div.uniqueVisualTreatments, 1);
  assert.equal(div.warnings.length, 0);
  for (const slot of prepared.slots) {
    assert.match(slot.spec.prompt.text, /warm matte plaster gallery plinth/i);
  }
});

test('AMD-10: disabled effects preserve existing v2.1 generation behavior byte-for-byte', () => {
  const ctx = makeContext(SIX_PRODUCT_FIXTURES[0]);
  const refs = [makeRef('m_s1', 'FRONT')];
  const baseV21 = prepareDesignCampaign({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_s1',
    profile: LIVE_PROFILE,
    baseSeed: 20261201,
  });
  const disabledFacade = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_s1',
    profile: LIVE_PROFILE,
    baseSeed: 20261201,
    creativeEffects: { enabled: false },
  });
  const omittedFacade = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_s1',
    profile: LIVE_PROFILE,
    baseSeed: 20261201,
  });

  assert.equal(disabledFacade.effectsLayerActive, false);
  assert.equal(omittedFacade.effectsLayerActive, false);
  assert.equal(disabledFacade.preparationDigest, baseV21.preparationDigest);
  assert.equal(omittedFacade.preparationDigest, baseV21.preparationDigest);
  for (let i = 0; i < baseV21.slots.length; i += 1) {
    assert.equal(disabledFacade.slots[i].spec.prompt.text, baseV21.slots[i].spec.prompt.text);
    assert.equal(disabledFacade.slots[i].spec.specDigest, baseV21.slots[i].spec.specDigest);
    assert.equal(disabledFacade.slots[i].spec.prompt.compilerVersion, COMPILER_V2_VERSION);
  }
});

test('AMD-11: no-effects assets receive zero hidden cinematic prompt blocks', () => {
  const ctx = makeContext({
    ...SIX_PRODUCT_FIXTURES[1],
    requestedRoles: ['hero', 'lifestyle', 'artistic'],
  });
  const refs = [makeRef('m_sun', 'FRONT')];
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_sun',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });

  for (const slot of prepared.slots.filter(s => s.artDirection?.effectMode === 'NONE')) {
    assert.equal(slot.effectsCompilationTrace?.active, false);
    assert.deepEqual(slot.effectsCompilationTrace?.includedEffects, []);
    assert.doesNotMatch(slot.spec.prompt.text, /Creative effect \(|Effect lighting:|Depth planes:|Supporting accent \(/);
  }
});

test('AMD-12: frozen Compiler v2.1 provenance remains unchanged and distinct from v2.2-effects-experimental', () => {
  assert.equal(COMPILER_V2_VERSION, 'design-image-compiler.v2.1');
  assert.equal(COMPILER_V2_2_EFFECTS_VERSION, 'design-image-compiler.v2.2.1-effects-experimental');
  assert.notEqual(COMPILER_V2_2_EFFECTS_FINGERPRINT, COMPILER_IMPLEMENTATION_FINGERPRINT);

  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[1], requestedRoles: ['artistic'] });
  const refs = [makeRef('m_sun2', 'FRONT')];
  const v21 = prepareDesignCampaign({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_sun2',
    profile: LIVE_PROFILE,
  });
  const v22 = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_sun2',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });

  assert.equal(v21.slots[0].spec.prompt.compilerVersion, COMPILER_V2_VERSION);
  assert.equal(v22.slots[0].spec.prompt.compilerVersion, COMPILER_V2_2_EFFECTS_VERSION);
  assert.notEqual(
    v21.slots[0].compilationTrace.compilerImplementationFingerprint,
    v22.slots[0].compilationTrace.compilerImplementationFingerprint,
  );
});

// ============================================================================
// TASK E12 — 20 NAMED OFFLINE VALIDATION SCENARIOS
// ============================================================================

test('E12-01: taxonomy covers all 6 canonical effect families and 6 visual treatments', () => {
  assert.equal(CANONICAL_EFFECT_FAMILIES.length, 6);
  assert.equal(CANONICAL_VISUAL_TREATMENTS.length, 6);
  for (const family of CANONICAL_EFFECT_FAMILIES) {
    const count = CREATIVE_EFFECT_TAXONOMY.filter(e => e.family === family).length;
    assert.ok(count >= 3, `expected >=3 effects in family ${family}, got ${count}`);
  }
});

test('E12-02: cinematic intensity on artistic slot produces a concrete visual mechanism, not keyword fluff', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[1], requestedRoles: ['artistic'] });
  const refs = [makeRef('m_s', 'FRONT')];
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_s',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });
  const slot = prepared.slots[0];
  assert.equal(slot.artDirection?.artisticIntensity, 'CINEMATIC');
  assert.equal(slot.artDirection?.effectMode, 'DOMINANT');
  assert.match(slot.spec.prompt.text, /Creative effect \(/);
  assert.match(slot.spec.prompt.text, /Product protection:/);
  assert.doesNotMatch(slot.spec.prompt.text, /high quality, dramatic lighting, artistic effects/i);
});

test('E12-03: all 6 canonical themes produce compatible and distinct primary artistic mechanisms across 6 product geometries', () => {
  const primaryEffectIds = new Set<string>();
  const hints = new Set<string>();

  for (const fixture of SIX_PRODUCT_FIXTURES) {
    const hint = inferProductCategoryHint({
      category: fixture.category,
      productType: fixture.productType,
      containerDescription: fixture.container,
    });
    hints.add(hint);

    const refs = [makeRef(`m_${fixture.themeId}`, 'FRONT')];
    const prepared = prepareDesignCampaignWithCreativeEffects({
      context: makeContext(fixture),
      references: refs,
      primaryMediaId: `m_${fixture.themeId}`,
      profile: LIVE_PROFILE,
      creativeEffects: { enabled: true },
    });
    assert.equal(prepared.artDirectionValidation?.valid, true);
    const artistic = prepared.artDirectionPlans.find(p => p.slotId === 'artistic')!;
    assert.ok(artistic.effectsPlan.primaryEffect, `missing primary effect for ${fixture.themeId}`);
    primaryEffectIds.add(artistic.effectsPlan.primaryEffect.effectId);
  }
  assert.equal(CANONICAL_THEME_IDS.length, 6);
  assert.ok(primaryEffectIds.size >= 5, `expected >=5 distinct primary effects across 6 themes, got ${primaryEffectIds.size}`);
  assert.ok(hints.size >= 5, `expected >=5 distinct category hints across 6 products, got ${hints.size}`);
});

test('E12-04: different semantic roles do not receive identical effect plans by default', () => {
  const ctx = makeContext({
    ...SIX_PRODUCT_FIXTURES[0],
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
  });
  const refs = [makeRef('m_f1', 'FRONT'), makeRef('m_p1', 'PACKAGING')];
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_f1',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });
  const signatures = prepared.artDirectionPlans.map(
    p => `${p.visualTreatment}|${p.artisticIntensity}|${p.effectMode}|${p.effectsPlan.primaryEffect?.effectId ?? 'NONE'}`,
  );
  assert.equal(new Set(signatures).size, prepared.artDirectionPlans.length);
});

test('E12-05: external proposal violating water restriction via liquid-ribbon substitution is rejected (HARD_FAILURE)', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[0], requestedRoles: ['artistic'] });
  const base = prepareDesignCampaign({
    context: ctx,
    references: [makeRef('m_1', 'FRONT')],
    primaryMediaId: 'm_1',
    profile: LIVE_PROFILE,
    userIntent: { explicitRestrictions: ['no water droplets'] },
  });
  const theme = getThemeVisualDna('clinical-science');
  const badProposal: ExternalArtDirectionProposal = {
    slotId: 'artistic',
    visualTreatment: 'CINEMATIC_EFFECTS',
    artisticIntensity: 'CINEMATIC',
    effectMode: 'DOMINANT',
    primaryEffect: {
      family: 'MATERIAL_DYNAMICS',
      label: 'Liquid Splash Ribbon',
      visualMechanism: 'a sweeping liquid ribbon splashing behind the serum bottle',
      materialCharacteristics: 'translucent flowing liquid ribbon',
      apparentMotion: 'splashing wave arc',
      lightingInteraction: 'backlit specular highlights',
      spatialRelationship: 'FLOWING_BEHIND',
      depthPlane: 'BACKGROUND',
      occlusionRisk: 'NONE',
      restrictionTags: [], // Even if caller omits tag, text guard catches liquid/splash!
    },
  };
  const plans = planCampaignArtDirection({
    context: ctx,
    theme,
    intent: base.creativeIntent,
    concepts: base.selectedConcepts,
    options: { enabled: true, externalProposals: [badProposal] },
  });
  const validation = validateCampaignArtDirection({ plans, theme, intent: base.creativeIntent });
  assert.equal(validation.valid, false);
  assert.ok(validation.hardFailures.some(f => f.code === 'EFFECT_USER_RESTRICTION_VIOLATED'));
});

test('E12-06: product identity and confirmed container facts remain mandatory in effects-enabled prompts', () => {
  const ctx = makeContext({
    ...SIX_PRODUCT_FIXTURES[3],
    visualFacts: [
      { factId: 'vf_c', field: 'container', value: 'flat round cobalt aluminum tin' },
      { factId: 'vf_col', field: 'colors', value: 'deep cobalt blue with crisp white typography' },
    ],
  });
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: [makeRef('m_t', 'FRONT')],
    primaryMediaId: 'm_t',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });
  const artistic = prepared.slots.find(s => s.slotId === 'artistic')!;
  assert.equal(artistic.compilationTrace.mandatoryInvariants.passed, true);
  assert.match(artistic.spec.prompt.text, /Nordic Balm Classic Protective Tin/);
  assert.match(artistic.spec.prompt.text, /flat round cobalt aluminum tin/);
  assert.match(artistic.spec.prompt.text, /deep cobalt blue with crisp white typography/);
});

test('E12-07: unsupported literal ingredient and efficacy claim proposals are rejected', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[1], requestedRoles: ['artistic'] });
  const base = prepareDesignCampaign({
    context: ctx,
    references: [makeRef('m_s', 'FRONT')],
    primaryMediaId: 'm_s',
    profile: LIVE_PROFILE,
  });
  const theme = getThemeVisualDna('optical-art');
  const badIngredientProposal: ExternalArtDirectionProposal = {
    slotId: 'artistic',
    visualTreatment: 'CINEMATIC_EFFECTS',
    artisticIntensity: 'CINEMATIC',
    effectMode: 'DOMINANT',
    primaryEffect: {
      family: 'OPTICAL',
      label: 'Citrus Vitamin C Aura',
      visualMechanism: 'floating vitamin C slices and SPF 50+ shield rays behind the tube',
      materialCharacteristics: 'fresh citrus slices and glowing UV barrier',
      apparentMotion: 'orbiting slices',
      lightingInteraction: 'golden backlit glow',
      spatialRelationship: 'ORBITING',
      depthPlane: 'BACKGROUND',
      occlusionRisk: 'NONE',
    },
  };
  const plans = planCampaignArtDirection({
    context: ctx,
    theme,
    intent: base.creativeIntent,
    concepts: base.selectedConcepts,
    options: { enabled: true, externalProposals: [badIngredientProposal] },
  });
  const validation = validateCampaignArtDirection({ plans, theme, intent: base.creativeIntent });
  assert.equal(validation.valid, false);
  assert.ok(validation.hardFailures.some(f => f.code === 'EFFECT_UNSUPPORTED_INGREDIENT_CLAIM'));
  assert.ok(validation.hardFailures.some(f => f.code === 'EFFECT_UNSUPPORTED_EFFICACY_CLAIM'));
});

test('E12-08: unsupported formula texture effect proposal is rejected when texture evidence is absent', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[2], requestedRoles: ['artistic'] });
  const base = prepareDesignCampaign({
    context: ctx,
    references: [makeRef('m_j', 'FRONT')],
    primaryMediaId: 'm_j',
    profile: LIVE_PROFILE,
  });
  const theme = getThemeVisualDna('sculptural-luxury');
  const badTexProposal: ExternalArtDirectionProposal = {
    slotId: 'artistic',
    visualTreatment: 'CINEMATIC_EFFECTS',
    artisticIntensity: 'CINEMATIC',
    effectMode: 'DOMINANT',
    primaryEffect: {
      family: 'MATERIAL_DYNAMICS',
      label: 'Cream Swirl Wave',
      visualMechanism: 'a glossy cream smear swirling around the jar base',
      materialCharacteristics: 'whipped white moisturizer cream dollop',
      apparentMotion: 'sweeping swirl',
      lightingInteraction: 'soft specular highlights',
      spatialRelationship: 'SURROUNDING',
      depthPlane: 'BACKGROUND',
      occlusionRisk: 'NONE',
    },
  };
  const plans = planCampaignArtDirection({
    context: ctx,
    theme,
    intent: base.creativeIntent,
    concepts: base.selectedConcepts,
    options: { enabled: true, externalProposals: [badTexProposal] },
  });
  const validation = validateCampaignArtDirection({ plans, theme, intent: base.creativeIntent });
  assert.equal(validation.valid, false);
  assert.ok(validation.hardFailures.some(f => f.code === 'EFFECT_FABRICATED_TEXTURE'));
});

test('E12-09: effects attempting to alter confirmed container geometry or recolor product are rejected', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[0], requestedRoles: ['artistic'] });
  const base = prepareDesignCampaign({
    context: ctx,
    references: [makeRef('m_g', 'FRONT')],
    primaryMediaId: 'm_g',
    profile: LIVE_PROFILE,
  });
  const theme = getThemeVisualDna('clinical-science');
  const geomProposal: ExternalArtDirectionProposal = {
    slotId: 'artistic',
    visualTreatment: 'CONCEPTUAL_ART',
    artisticIntensity: 'CINEMATIC',
    effectMode: 'DOMINANT',
    primaryEffect: {
      family: 'OPTICAL',
      label: 'Distortion Lens',
      visualMechanism: 'optical warp that will reshape container proportions and recolor bottle glass in cobalt',
      materialCharacteristics: 'curved glass lens',
      apparentMotion: 'radial warp',
      lightingInteraction: 'harsh refraction',
      spatialRelationship: 'FRAMING',
      depthPlane: 'BACKGROUND',
      occlusionRisk: 'LOW',
    },
  };
  const plans = planCampaignArtDirection({
    context: ctx,
    theme,
    intent: base.creativeIntent,
    concepts: base.selectedConcepts,
    options: { enabled: true, externalProposals: [geomProposal] },
  });
  const validation = validateCampaignArtDirection({ plans, theme, intent: base.creativeIntent });
  assert.equal(validation.valid, false);
  assert.ok(validation.hardFailures.some(f => f.code === 'EFFECT_PRODUCT_GEOMETRY_OVERRIDE'));
  assert.ok(validation.hardFailures.some(f => f.code === 'EFFECT_PRODUCT_COLOR_OVERRIDE'));
});

test('E12-10: excessive label occlusion on primary effect is rejected; occluding supporting effect is deterministically repaired', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[1], requestedRoles: ['artistic'] });
  const base = prepareDesignCampaign({
    context: ctx,
    references: [makeRef('m_o', 'FRONT')],
    primaryMediaId: 'm_o',
    profile: LIVE_PROFILE,
  });
  const theme = getThemeVisualDna('optical-art');

  // Primary occlusion -> HARD_FAILURE (not repairable)
  const primaryOccluding: ExternalArtDirectionProposal = {
    slotId: 'artistic',
    visualTreatment: 'CINEMATIC_EFFECTS',
    artisticIntensity: 'CINEMATIC',
    effectMode: 'DOMINANT',
    primaryEffect: {
      family: 'OPTICAL',
      label: 'Dense Foreground Prism',
      visualMechanism: 'thick faceted glass prism wrapping across the front label',
      materialCharacteristics: 'dense frosted crystal',
      apparentMotion: 'static foreground bar',
      lightingInteraction: 'bright flare across label',
      spatialRelationship: 'FOREGROUND_DEPTH',
      depthPlane: 'FOREGROUND',
      occlusionRisk: 'HIGH',
    },
  };
  const badPlans = planCampaignArtDirection({
    context: ctx,
    theme,
    intent: base.creativeIntent,
    concepts: base.selectedConcepts,
    options: { enabled: true, externalProposals: [primaryOccluding] },
  });
  const badVal = validateCampaignArtDirection({ plans: badPlans, theme, intent: base.creativeIntent });
  assert.equal(badVal.valid, false);
  assert.ok(badVal.hardFailures.some(f => f.code === 'EFFECT_LABEL_OCCLUSION_RISK' && !f.repairEligible));

  // Supporting occlusion -> deterministically stripped by repairArtDirectionPlans
  const supportOccluding: ExternalArtDirectionProposal = {
    slotId: 'artistic',
    visualTreatment: 'CINEMATIC_EFFECTS',
    artisticIntensity: 'CINEMATIC',
    effectMode: 'DOMINANT',
    primaryEffect: {
      effectId: 'opt_sculptural_light_ribbon',
      family: 'OPTICAL',
      label: 'Sculptural Light Ribbon',
      visualMechanism: 'prismatic light ribbon curving cleanly behind the tube',
      materialCharacteristics: 'bent optical glass beam',
      apparentMotion: 'sweeping S-curve',
      lightingInteraction: 'clean rim backlight',
      spatialRelationship: 'FLOWING_BEHIND',
      depthPlane: 'BACKGROUND',
      occlusionRisk: 'NONE',
    },
    supportingEffects: [
      {
        effectId: 'bad_fg_smoke',
        family: 'PARTICLE_ATMOSPHERIC',
        label: 'Heavy Foreground Fog',
        visualMechanism: 'thick fog cloud covering front label',
        materialCharacteristics: 'dense opaque fog',
        apparentMotion: 'drifting cloud',
        lightingInteraction: 'flat scatter',
        spatialRelationship: 'FOREGROUND_DEPTH',
        depthPlane: 'FOREGROUND',
        occlusionRisk: 'HIGH',
      },
    ],
  };
  const supPlans = planCampaignArtDirection({
    context: ctx,
    theme,
    intent: base.creativeIntent,
    concepts: base.selectedConcepts,
    options: { enabled: true, externalProposals: [supportOccluding] },
  });
  const initialVal = validateCampaignArtDirection({ plans: supPlans, theme, intent: base.creativeIntent });
  assert.equal(initialVal.valid, false);
  const repaired = repairArtDirectionPlans({
    plans: supPlans,
    theme,
    intent: base.creativeIntent,
    initialValidation: initialVal,
  });
  assert.equal(repaired.validation.valid, true);
  assert.equal(repaired.plans[0].effectsPlan.supportingEffects.length, 0);
  assert.ok(repaired.repairedSlotIds.includes('artistic'));
});

test('E12-11: approved Worker prompt byte limit (2800 B) is enforced across all 6 themes and 5 roles', () => {
  for (const fixture of SIX_PRODUCT_FIXTURES) {
    const refs = [makeRef(`m_b_${fixture.themeId}`, 'FRONT')];
    const prepared = prepareDesignCampaignWithCreativeEffects({
      context: makeContext(fixture),
      references: refs,
      primaryMediaId: `m_b_${fixture.themeId}`,
      profile: LIVE_PROFILE,
      creativeEffects: { enabled: true },
    });
    for (const slot of prepared.slots) {
      const bytes = Buffer.byteLength(slot.spec.prompt.text, 'utf8');
      assert.ok(bytes <= LIVE_PROFILE.maxPromptBytes, `${fixture.themeId}/${slot.slotId}: ${bytes} > 2800`);
      assert.equal(slot.effectsCompilationTrace?.finalPromptBytes, bytes);
      assert.equal(slot.effectsCompilationTrace?.applicableByteLimit, 2800);
    }
  }
});

test('E12-12: mandatory primary effect mechanism survives valid prompt compression while optional blocks drop', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[1], requestedRoles: ['artistic'] });
  const refs = [makeRef('m_tight', 'FRONT')];
  const full = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_tight',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });
  const fullBytes = full.slots[0].effectsCompilationTrace!.finalPromptBytes;
  // Choose a tight budget smaller than full prompt but large enough for mandatory instructions
  const tightLimit = Math.max(fullBytes - 420, 1550);
  const tightProfile: WorkerProfile = { ...LIVE_PROFILE, maxPromptBytes: tightLimit };

  const compressed = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_tight',
    profile: tightProfile,
    creativeEffects: { enabled: true },
  });
  const slot = compressed.slots[0];
  assert.ok(slot.effectsCompilationTrace!.finalPromptBytes <= tightLimit);
  assert.ok(slot.effectsCompilationTrace!.removedOptionalInstructions.length > 0);
  assert.equal(slot.compilationTrace.mandatoryInvariants.passed, true);
  assert.ok(
    slot.effectsCompilationTrace!.includedEffects.includes(slot.artDirection!.effectsPlan.primaryEffect!.effectId),
    'mandatory primary effect must survive valid compression',
  );
  assert.match(slot.spec.prompt.text, /Creative effect \(/);
  assert.match(slot.spec.prompt.text, /Product protection:/);
});

test('E12-13: invalid mandatory byte overflow fails explicitly with DESIGN_PROMPT_LIMIT', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[1], requestedRoles: ['artistic'] });
  const refs = [makeRef('m_ovf', 'FRONT')];
  const impossibleProfile: WorkerProfile = { ...LIVE_PROFILE, maxPromptBytes: 512 };

  assert.throws(
    () =>
      prepareDesignCampaignWithCreativeEffects({
        context: ctx,
        references: refs,
        primaryMediaId: 'm_ovf',
        profile: impossibleProfile,
        creativeEffects: { enabled: true },
      }),
    (err: unknown) => err instanceof Error && err.message.includes('DESIGN_PROMPT_LIMIT'),
  );
});

test('E12-14: identical inputs produce byte-identical deterministic plans and prompts', () => {
  const ctx = makeContext(SIX_PRODUCT_FIXTURES[2]);
  const refs = [makeRef('m_det', 'FRONT')];
  const input = {
    context: ctx,
    references: refs,
    primaryMediaId: 'm_det',
    profile: LIVE_PROFILE,
    baseSeed: 20261221,
    creativeEffects: { enabled: true } as CreativeEffectsOptions,
  };
  const run1 = prepareDesignCampaignWithCreativeEffects(input);
  const run2 = prepareDesignCampaignWithCreativeEffects(input);
  assert.equal(run1.preparationDigest, run2.preparationDigest);
  for (let i = 0; i < run1.slots.length; i += 1) {
    assert.equal(run1.slots[i].spec.prompt.text, run2.slots[i].spec.prompt.text);
    assert.equal(run1.slots[i].spec.specDigest, run2.slots[i].spec.specDigest);
  }
});

test('E12-15: valid external LLM art direction proposal compiles cleanly through the shared validator and v2.2 compiler', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[0], requestedRoles: ['hero', 'artistic'] });
  const refs = [makeRef('m_ext', 'FRONT')];
  const extProposals: readonly ExternalArtDirectionProposal[] = [
    {
      slotId: 'hero',
      visualTreatment: 'CREATIVE_EDITORIAL',
      artisticIntensity: 'EDITORIAL',
      effectMode: 'NONE',
    },
    {
      slotId: 'artistic',
      visualTreatment: 'CINEMATIC_EFFECTS',
      artisticIntensity: 'CINEMATIC',
      effectMode: 'DOMINANT',
      visualMetaphor: 'Structured light architecture expressing serum purity',
      primaryEffect: {
        effectId: 'ext_llm_light_planes',
        family: 'SCIENTIFIC_ABSTRACTION',
        label: 'Layered Glass Light Planes',
        visualMechanism: 'parallel frosted glass light planes stepping back behind the serum bottle',
        materialCharacteristics: 'optical architectural glass ribs with crisp cobalt edge illumination',
        apparentMotion: 'disciplined parallax depth planes',
        lightingInteraction: 'cool precision rim light balanced by neutral front product fill',
        spatialRelationship: 'BACKGROUND_PASS_THROUGH',
        depthPlane: 'BACKGROUND',
        occlusionRisk: 'NONE',
      },
    },
  ];

  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_ext',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true, externalProposals: extProposals },
  });
  assert.equal(prepared.artDirectionValidation?.valid, true);
  assert.equal(prepared.slots[0].artDirection?.effectsPlan.provenance.plannerSource, 'EXTERNAL_LLM_PROPOSAL');
  assert.equal(prepared.slots[0].effectsCompilationTrace?.active, false);
  assert.equal(prepared.slots[1].effectsCompilationTrace?.active, true);
  assert.deepEqual(prepared.slots[1].effectsCompilationTrace?.includedEffects, ['ext_llm_light_planes']);
  assert.match(prepared.slots[1].spec.prompt.text, /Layered Glass Light Planes/);
});

test('E12-16: extended diversity heuristic avoids double-counting, stays bounded in [0,1], and carries honest disclaimer', () => {
  const ctx = makeContext({
    ...SIX_PRODUCT_FIXTURES[0],
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
  });
  const refs = [makeRef('m_d_f', 'FRONT'), makeRef('m_d_p', 'PACKAGING')];
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_d_f',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });
  const report = evaluateExtendedCampaignDiversity({
    plans: prepared.artDirectionPlans,
    theme: getThemeVisualDna('clinical-science'),
  });
  assert.ok(report.extendedDiversityScore >= 0 && report.extendedDiversityScore <= 1);
  assert.match(report.heuristicDisclaimer, /does NOT measure rendered image diversity or visual quality/i);
  assert.equal(report.themeCohesionPreserved, true);
  assert.equal(report.hasMixedEffectModes, true);
});

test('E12-17: existing reference selection bindings remain byte-for-byte identical with effects enabled vs disabled', () => {
  const ctx = makeContext({
    ...SIX_PRODUCT_FIXTURES[0],
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
  });
  const refs = [
    makeRef('m_ref_front', 'FRONT'),
    makeRef('m_ref_alt', 'ALTERNATE'),
    makeRef('m_ref_pack', 'PACKAGING'),
  ];
  const v21 = prepareDesignCampaign({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_ref_front',
    profile: LIVE_PROFILE,
  });
  const v22 = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_ref_front',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });
  assert.equal(v21.slots.length, v22.slots.length);
  for (let i = 0; i < v21.slots.length; i += 1) {
    assert.deepEqual(v22.slots[i].bindings, v21.slots[i].bindings);
  }
});

test('E12-18: alternate-hero fallback from missing packaging avoids fabricated packaging effects', () => {
  const ctx = makeContext({
    ...SIX_PRODUCT_FIXTURES[2],
    requestedRoles: ['hero', 'packaging', 'artistic'],
  });
  const refs = [makeRef('m_only_front', 'FRONT')];
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_only_front',
    profile: LIVE_PROFILE,
    acknowledgedFallbackRoles: ['packaging'],
    creativeEffects: { enabled: true },
  });
  const fallbackSlot = prepared.slots.find(s => s.requestedRole === 'packaging')!;
  assert.equal(fallbackSlot.effectiveRole, 'alternate-hero');
  assert.equal(prepared.artDirectionValidation?.valid, true);
  assert.doesNotMatch(fallbackSlot.spec.prompt.text, /beside its verified packaging/i);
});

test('E12-19: direct compileImagePromptV22WithEffects with effectsEnabled=false delegates identically to v2.1', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[1], requestedRoles: ['artistic'] });
  const refs = [makeRef('m_direct', 'FRONT')];
  const v21Prepared = prepareDesignCampaign({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_direct',
    profile: LIVE_PROFILE,
  });
  const slot = v21Prepared.slots[0];
  const compilerPayload = {
    context: ctx,
    plan: v21Prepared.plan,
    bindings: [...slot.bindings],
    slotId: slot.slotId,
    modelProfileId: LIVE_PROFILE.id,
    workflowDigest: LIVE_PROFILE.workflowDigest,
    modelDigest: LIVE_PROFILE.modelDigest,
    limits: {
      maxPromptBytes: LIVE_PROFILE.maxPromptBytes,
      maxPromptTokens: LIVE_PROFILE.maxPromptBytes,
      constraintsVersion: 'design-image-baseline.v1',
    },
    inference: slot.spec.inference,
    inputDigest: slot.spec.prompt.inputDigest,
  };
  const directV21 = compileImagePromptWithTrace(compilerPayload, undefined, {
    themeVisualDna: getThemeVisualDna('optical-art'),
    resolvedCreativeIntent: v21Prepared.creativeIntent,
    validatedConcept: v21Prepared.selectedConcepts[0],
    selectionTrace: slot.selectionTrace,
    campaignValidation: v21Prepared.campaignValidation,
    workerProfile: LIVE_PROFILE,
    requireFullContext: true,
  });
  const directV22Off = compileImagePromptV22WithEffects(compilerPayload, undefined, {
    themeVisualDna: getThemeVisualDna('optical-art'),
    resolvedCreativeIntent: v21Prepared.creativeIntent,
    validatedConcept: v21Prepared.selectedConcepts[0],
    selectionTrace: slot.selectionTrace,
    campaignValidation: v21Prepared.campaignValidation,
    workerProfile: LIVE_PROFILE,
    requireFullContext: true,
    effectsEnabled: false,
  });
  assert.equal(directV22Off.spec.specDigest, directV21.spec.specDigest);
  assert.equal(directV22Off.spec.prompt.text, directV21.spec.prompt.text);
  assert.equal(directV22Off.effectsTrace.active, false);
});

test('E12-20: effectMode=NONE with stray attached effects is caught and deterministically repaired', () => {
  const ctx = makeContext({ ...SIX_PRODUCT_FIXTURES[0], requestedRoles: ['hero'] });
  const base = prepareDesignCampaign({
    context: ctx,
    references: [makeRef('m_stray', 'FRONT')],
    primaryMediaId: 'm_stray',
    profile: LIVE_PROFILE,
  });
  const theme = getThemeVisualDna('clinical-science');
  const strayProposal: ExternalArtDirectionProposal = {
    slotId: 'hero',
    visualTreatment: 'CLEAN_COMMERCIAL',
    artisticIntensity: 'CLEAN',
    effectMode: 'NONE',
    primaryEffect: {
      effectId: 'stray_fx',
      family: 'OPTICAL',
      label: 'Stray Halo',
      visualMechanism: 'stray light halo',
      materialCharacteristics: 'light ring',
      apparentMotion: 'static',
      lightingInteraction: 'rim',
      spatialRelationship: 'FRAMING',
      depthPlane: 'BACKGROUND',
      occlusionRisk: 'NONE',
    },
  };
  const plans = planCampaignArtDirection({
    context: ctx,
    theme,
    intent: base.creativeIntent,
    concepts: base.selectedConcepts,
    options: { enabled: true, externalProposals: [strayProposal] },
  });
  const initialVal = validateCampaignArtDirection({ plans, theme, intent: base.creativeIntent });
  assert.equal(initialVal.valid, false);
  assert.ok(initialVal.hardFailures.some(f => f.code === 'EFFECT_MODE_NONE_HAS_EFFECTS' && f.repairEligible));

  const repaired = repairArtDirectionPlans({
    plans,
    theme,
    intent: base.creativeIntent,
    initialValidation: initialVal,
  });
  assert.equal(repaired.validation.valid, true);
  assert.equal(repaired.plans[0].effectsPlan.primaryEffect, null);
  assert.equal(repaired.plans[0].effectsPlan.supportingEffects.length, 0);
});
