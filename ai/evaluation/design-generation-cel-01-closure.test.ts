import assert from 'node:assert/strict';
import test from 'node:test';
import fluxProfileDoc from '../design-worker/flux3-int8-convrot-profile.json';
import {
  COMPILER_IMPLEMENTATION_FINGERPRINT,
  COMPILER_V2_VERSION,
} from '../src/design-generation/compiler';
import { designDigest, validateDesign, type CompilerInput, type WorkerProfile } from '../src/design-generation/contract';
import {
  COMPILER_V2_2_1_EFFECTS_VERSION,
  COMPILER_V2_2_EFFECTS_FINGERPRINT,
  COMPILER_V2_2_PREVIOUS_VERSION,
  compileImagePromptV22WithEffects,
  detectMalformedMaterialInPrompt,
  planCampaignArtDirection,
  prepareDesignCampaignWithCreativeEffects,
  resolveCreativeMechanism,
  validateAndNormalizeMaterialDescription,
  validateCampaignArtDirection,
} from '../src/design-generation/creative-effects';
import type { CreativeContext, RequestedRole } from '../src/design-generation/baseline-planner';
import { prepareDesignCampaign } from '../src/design-generation/prepare-campaign';
import { compileImagePromptV1 } from '../src/design-generation/prompt/compiler-v1-baseline';
import type { AvailableReference } from '../src/design-generation/references';
import { CANONICAL_THEME_IDS, getThemeVisualDna, type DesignThemeId } from '../src/design-generation/theme-dna';

const LIVE_PROFILE = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');

function hexHash(seed: string): string {
  let out = '';
  for (let i = 0; i < 64; i += 1) {
    out += ((seed.charCodeAt(i % seed.length) + i * 29) % 16).toString(16);
  }
  return out;
}

function makeRef(
  mediaId: string,
  role: AvailableReference['metadata']['roles'][number],
): AvailableReference {
  const sha = hexHash(mediaId);
  return {
    derivativeAssetId: `drv_${mediaId}`,
    derivativeSha256: sha,
    sizeBytes: 240_000,
    metadata: {
      mediaId,
      sha256: sha,
      roles: [role],
      quality: 'USABLE',
      identityMatch: 'MATCH',
      evidence: [],
    },
  };
}

function makeCtx(opts: {
  readonly id: string;
  readonly brand: string;
  readonly name: string;
  readonly category: 'Skincare' | 'Cosmetics';
  readonly productType: string;
  readonly container: string;
  readonly themeId: DesignThemeId;
  readonly roles: readonly RequestedRole[];
}): CreativeContext {
  const settings: CreativeContext['settings'] = {
    themeId: opts.themeId,
    requestedRoles: [...opts.roles],
    includeContent: false,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
  };
  const digest = designDigest({ id: opts.id, brand: opts.brand, name: opts.name, settings });
  return {
    generationId: opts.id,
    snapshotDigest: digest,
    profile: {
      id: `prof_${opts.id}`,
      projectId: 'proj_cel01_closure',
      productId: `prd_${opts.id}`,
      version: 1,
      facts: {
        brand: opts.brand,
        name: opts.name,
        category: opts.category,
        productType: opts.productType,
        summary: `${opts.brand} ${opts.name} (${opts.container})`,
        benefits: ['hydration'],
        usps: [],
        ingredients: [],
        claims: [],
        useCases: ['daily skincare'],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'baseline',
        modelVersion: 'cel-01-closure-fixture',
        promptVersion: 'v1',
        configurationVersion: 'v1',
        inputDigest: digest,
        simulated: true,
        createdAt: '2026-12-19T00:00:00Z',
      },
      status: 'approved',
      confirmedAt: '2026-12-19T00:00:00Z',
    },
    visualProfileId: `vp_${opts.id}`,
    visualFacts: [{ factId: 'vf_container', field: 'container', value: opts.container }],
    approvedFacts: [],
    settings,
  };
}

// ============================================================================
// CL01 — UNIFIED CREATIVE MECHANISM RESOLUTION TESTS
// ============================================================================

test('CL01-01: PRESERVE retains valid effect-free legacy mechanism without injecting effects', () => {
  const ctx = makeCtx({
    id: 'cl01_preserve',
    brand: 'Aurelia Lab',
    name: 'Barrier Serum',
    category: 'Skincare',
    productType: 'serum',
    container: 'frosted glass dropper bottle',
    themeId: 'clinical-science',
    roles: ['hero', 'lifestyle', 'artistic'],
  });
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: [makeRef('m_p1', 'FRONT')],
    primaryMediaId: 'm_p1',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });
  const hero = prepared.slots.find(s => s.slotId === 'hero')!;
  assert.equal(hero.effectsCompilationTrace?.mechanismResolution?.outcome, 'PRESERVE');
  assert.equal(hero.effectsCompilationTrace?.mechanismResolution?.keepLegacyMechanismInstruction, true);
  assert.match(hero.spec.prompt.text, /Visual mechanism:/);
  assert.doesNotMatch(hero.spec.prompt.text, /Creative effect \(/);
});

test('CL01-02: COMPLEMENT unifies compatible optical-art legacy + Sculptural Light Ribbon with supporting caustics and zero duplicate mechanism text', () => {
  const ctx = makeCtx({
    id: 'cl01_complement',
    brand: 'Helios Derm',
    name: 'UV Fluid',
    category: 'Skincare',
    productType: 'sunscreen',
    container: 'matte white and orange squeeze tube',
    themeId: 'optical-art',
    roles: ['hero', 'lifestyle', 'artistic'],
  });
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: [makeRef('m_opt', 'FRONT')],
    primaryMediaId: 'm_opt',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });
  const artistic = prepared.slots.find(s => s.slotId === 'artistic')!;
  const res = artistic.effectsCompilationTrace?.mechanismResolution;
  assert.equal(res?.outcome, 'COMPLEMENT');
  assert.equal(res?.resolvedDominantMechanism, 'Sculptural Light Ribbon');
  assert.ok(res!.retainedSupportingMechanisms.includes('Optical Caustics'));
  assert.ok(res!.removedOrReplacedInstructions.includes('dir_mechanism'));
  assert.doesNotMatch(artistic.spec.prompt.text, /\bVisual mechanism:/i);
  assert.match(artistic.spec.prompt.text, /Creative effect \(Sculptural Light Ribbon\):/);
});

test('CL01-03: REPLACE replaces incompatible optical-refraction legacy on sculptural-luxury NIVEA tin and cleans stale refractive framing', () => {
  const ctx = makeCtx({
    id: 'cl01_replace',
    brand: 'NIVEA',
    name: 'Creme 150 mL',
    category: 'Skincare',
    productType: 'moisturizer',
    container: 'Flat round blue aluminum tin',
    themeId: 'sculptural-luxury',
    roles: ['hero', 'lifestyle', 'artistic'],
  });
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: [makeRef('m_tin', 'FRONT')],
    primaryMediaId: 'm_tin',
    profile: LIVE_PROFILE,
    creativeEffects: { enabled: true },
  });
  const artistic = prepared.slots.find(s => s.slotId === 'artistic')!;
  const res = artistic.effectsCompilationTrace?.mechanismResolution;
  assert.equal(res?.outcome, 'REPLACE');
  assert.equal(res?.originalLegacyMechanism, 'optical-refraction');
  assert.equal(res?.resolvedDominantMechanism, 'Flowing Sculptural Fabric');
  assert.doesNotMatch(artistic.spec.prompt.text, /\bVisual mechanism:\s*optical refraction/i);
  assert.doesNotMatch(artistic.spec.prompt.text, /\bagainst refractive light\b/i);
  assert.match(artistic.spec.prompt.text, /Creative effect \(Flowing Sculptural Fabric\):/);
  assert.match(artistic.spec.prompt.text, /Flat round blue aluminum tin/);
});

test('CL01-04: REJECT fails closed when proposed incompatible effect tries to override explicit user-mandated legacy mechanism', () => {
  const ctx = makeCtx({
    id: 'cl01_reject',
    brand: 'Maison Velours',
    name: 'Barrier Cream',
    category: 'Skincare',
    productType: 'moisturizer',
    container: 'heavyweight frosted glass jar',
    themeId: 'sculptural-luxury',
    roles: ['artistic'],
  });
  const base = prepareDesignCampaign({
    context: ctx,
    references: [makeRef('m_rej', 'FRONT')],
    primaryMediaId: 'm_rej',
    profile: LIVE_PROFILE,
    userIntent: { preferredMechanisms: ['optical-refraction'] },
  });
  const theme = getThemeVisualDna('sculptural-luxury');
  const plans = planCampaignArtDirection({
    context: ctx,
    theme,
    intent: base.creativeIntent,
    concepts: base.selectedConcepts,
    options: { enabled: true },
  });
  // Primary effect for sculptural-luxury is Flowing Sculptural Fabric (MATERIAL_DYNAMICS), incompatible with user-mandated optical-refraction
  assert.equal(plans[0].effectsPlan.primaryEffect?.family, 'MATERIAL_DYNAMICS');
  assert.throws(
    () =>
      resolveCreativeMechanism({
        legacyConcept: { ...base.selectedConcepts[0], visualMechanism: 'optical-refraction' },
        artDirection: plans[0],
        intent: base.creativeIntent,
      }),
    (err: unknown) => err instanceof Error && err.message.includes('DESIGN_MECHANISM_CONFLICT'),
  );
});

test('CL01-05: six themes do not converge to optical-refraction and emit zero stale legacy Visual mechanism clauses on effects-enabled Artistic slots', () => {
  const dominantSet = new Set<string>();
  for (const themeId of CANONICAL_THEME_IDS) {
    const ctx = makeCtx({
      id: `cl01_theme_${themeId}`,
      brand: 'Test Brand',
      name: 'Test Formula',
      category: 'Skincare',
      productType: themeId === 'optical-art' ? 'sunscreen' : themeId === 'clinical-science' ? 'serum' : 'moisturizer',
      container: 'minimal glass container',
      themeId,
      roles: ['hero', 'lifestyle', 'artistic'],
    });
    const prepared = prepareDesignCampaignWithCreativeEffects({
      context: ctx,
      references: [makeRef(`m_${themeId}`, 'FRONT')],
      primaryMediaId: `m_${themeId}`,
      profile: LIVE_PROFILE,
      creativeEffects: { enabled: true },
    });
    const artistic = prepared.slots.find(s => s.slotId === 'artistic')!;
    const dominant = artistic.effectsCompilationTrace?.mechanismResolution?.resolvedDominantMechanism;
    assert.ok(dominant);
    dominantSet.add(dominant);
    assert.doesNotMatch(artistic.spec.prompt.text, /\bVisual mechanism:/i);
  }
  assert.ok(dominantSet.size >= 5, `expected >=5 distinct dominant mechanisms across 6 themes, got ${dominantSet.size}`);
});

// ============================================================================
// CL02 — MATERIAL SEMANTIC COMPATIBILITY TESTS
// ============================================================================

test('CL02-01: normalizes reproduced malformed satin ("translucent soft champagne satin planes") cleanly with trace', () => {
  const trace = validateAndNormalizeMaterialDescription({
    description: 'set in a sculptural set featuring translucent soft champagne satin planes around the product',
    preservedEvidenceConstraints: ['singleRef:true'],
  });
  assert.equal(trace.valid, true);
  assert.equal(trace.materialIdentity, 'SATIN_SILK_FABRIC');
  assert.ok(trace.compatibilityFindings.some(f => f.code === 'OPAQUE_MATERIAL_MARKED_TRANSLUCENT'));
  assert.doesNotMatch(trace.correctedDescription, /translucent soft champagne satin/i);
  assert.match(trace.correctedDescription, /champagne satin in flowing sculptural folds/i);
  assert.deepEqual(detectMalformedMaterialInPrompt(trace.correctedDescription), []);
});

test('CL02-02: normalizes reproduced malformed metallic ("translucent polished metallic accents planes") cleanly with trace', () => {
  const trace = validateAndNormalizeMaterialDescription({
    description: 'featuring subtle prismatic edge caustics and translucent polished metallic accents planes',
  });
  assert.equal(trace.valid, true);
  assert.equal(trace.materialIdentity, 'METAL');
  assert.ok(trace.compatibilityFindings.some(f => f.code === 'OPAQUE_MATERIAL_MARKED_TRANSLUCENT'));
  assert.doesNotMatch(trace.correctedDescription, /translucent polished metallic/i);
  assert.match(trace.correctedDescription, /polished metallic reflectors/i);
  assert.deepEqual(detectMalformedMaterialInPrompt(trace.correctedDescription), []);
});

test('CL02-03: preserves valid optical glass and intentionally composite/perforated/sheer materials untouched', () => {
  const glass = validateAndNormalizeMaterialDescription({
    description: 'translucent borosilicate glass planes with crisp refractive light dispersion',
  });
  assert.equal(glass.valid, true);
  assert.equal(glass.materialIdentity, 'GLASS_OPTICAL');
  assert.equal(glass.correctionReason, null);
  assert.equal(glass.correctedDescription, glass.originalDescription);

  const composite = validateAndNormalizeMaterialDescription({
    description: 'perforated brushed aluminum mesh layered over translucent frosted acrylic',
  });
  assert.equal(composite.valid, true);
  assert.equal(composite.materialIdentity, 'COMPOSITE_INTENTIONAL');
  assert.equal(composite.correctionReason, null);
});

test('CL02-04: rejects environmental material descriptions that confuse decorative abstraction with product formulation or container material', () => {
  const formulaConfusion = validateAndNormalizeMaterialDescription({
    description: 'actual serum liquid translucent viscosity pooling around the bottle',
  });
  assert.equal(formulaConfusion.valid, false);
  assert.ok(formulaConfusion.compatibilityFindings.some(f => f.code === 'PRODUCT_FORMULATION_CONFUSION'));

  const containerOverride = validateAndNormalizeMaterialDescription({
    description: 'turning the tin into a transparent crystal cylinder',
  });
  assert.equal(containerOverride.valid, false);
  assert.ok(containerOverride.compatibilityFindings.some(f => f.code === 'PRODUCT_MATERIAL_OVERRIDE'));
});

test('CL02-05: direct v2.2.1 compilation cleans malformed legacy scene text from raw CompilerInput while preserving confirmed aluminum tin geometry', () => {
  const ctx = makeCtx({
    id: 'cl02_direct_clean',
    brand: 'NIVEA',
    name: 'Creme 150 mL',
    category: 'Skincare',
    productType: 'moisturizer',
    container: 'Flat round blue aluminum tin',
    themeId: 'sculptural-luxury',
    roles: ['hero', 'lifestyle', 'artistic'],
  });
  // Prepare raw v2.1 campaign (which contains frozen legacy "translucent soft champagne satin planes" in artistic scene)
  const baseV21 = prepareDesignCampaign({
    context: ctx,
    references: [makeRef('m_raw_tin', 'FRONT')],
    primaryMediaId: 'm_raw_tin',
    profile: LIVE_PROFILE,
  });
  const artSlot = baseV21.slots[2];
  assert.match(artSlot.spec.prompt.text, /translucent soft champagne satin planes/i);

  const theme = getThemeVisualDna('sculptural-luxury');
  const artPlans = planCampaignArtDirection({
    context: ctx,
    theme,
    intent: baseV21.creativeIntent,
    concepts: baseV21.selectedConcepts,
    options: { enabled: true },
  });
  const artVal = validateCampaignArtDirection({ plans: artPlans, theme, intent: baseV21.creativeIntent });

  const rawPayload: Omit<CompilerInput, 'inputDigest'> = {
    context: ctx,
    plan: baseV21.plan,
    bindings: [...artSlot.bindings],
    slotId: artSlot.slotId,
    modelProfileId: LIVE_PROFILE.id,
    workflowDigest: LIVE_PROFILE.workflowDigest,
    modelDigest: LIVE_PROFILE.modelDigest,
    limits: {
      maxPromptBytes: LIVE_PROFILE.maxPromptBytes,
      maxPromptTokens: LIVE_PROFILE.maxPromptBytes,
      constraintsVersion: 'design-image-baseline.v1',
    },
    inference: artSlot.spec.inference,
  };
  const compiled = compileImagePromptV22WithEffects(
    { ...rawPayload, inputDigest: designDigest(rawPayload) },
    undefined,
    {
      themeVisualDna: theme,
      resolvedCreativeIntent: baseV21.creativeIntent,
      validatedConcept: baseV21.selectedConcepts[2],
      selectionTrace: artSlot.selectionTrace,
      campaignValidation: baseV21.campaignValidation,
      workerProfile: LIVE_PROFILE,
      requireFullContext: true,
      effectsEnabled: true,
      artDirection: artPlans[2],
      artDirectionValidation: artVal,
    },
  );

  assert.doesNotMatch(compiled.spec.prompt.text, /translucent soft champagne satin planes/i);
  assert.doesNotMatch(compiled.spec.prompt.text, /\bVisual mechanism:/i);
  assert.doesNotMatch(compiled.spec.prompt.text, /\bagainst refractive light\b/i);
  assert.match(compiled.spec.prompt.text, /Flat round blue aluminum tin/);
  assert.match(compiled.spec.prompt.text, /Creative effect \(Flowing Sculptural Fabric\):/);
  assert.ok(compiled.effectsTrace.materialTraces.some(t => t.correctionReason !== null));
  assert.deepEqual(detectMalformedMaterialInPrompt(compiled.spec.prompt.text), []);
});

// ============================================================================
// CL04 & CL05 — MIXED VISUAL TREATMENT (NONE + SUBTLE + DOMINANT) & BUDGET TESTS
// ============================================================================

test('CL05-01: mixed-treatment 5-role campaign combines NONE, SUBTLE, and DOMINANT effect modes cleanly under one ThemeVisualDna', () => {
  const ctx = makeCtx({
    id: 'cl05_mixed_3modes',
    brand: 'Helios Derm',
    name: 'Daily Defense Milk',
    category: 'Skincare',
    productType: 'sunscreen',
    container: 'matte white and orange squeeze tube',
    themeId: 'optical-art',
    roles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
  });
  const refs = [
    makeRef('m_mix_f', 'FRONT'),
    makeRef('m_mix_p', 'PACKAGING'),
    makeRef('m_mix_t', 'TEXTURE'),
  ];
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: refs,
    primaryMediaId: 'm_mix_f',
    profile: LIVE_PROFILE,
    creativeEffects: {
      enabled: true,
      preferredTreatmentBySlot: {
        hero: 'CREATIVE_EDITORIAL',
        packaging: 'CLEAN_COMMERCIAL',
        lifestyle: 'NATURAL_LIFESTYLE',
        artistic: 'CINEMATIC_EFFECTS',
        texture: 'MACRO_SENSORY',
      },
      preferredEffectModeBySlot: {
        hero: 'SUBTLE',
        packaging: 'NONE',
        lifestyle: 'NONE',
        artistic: 'DOMINANT',
        texture: 'NONE',
      },
    },
  });

  assert.equal(prepared.artDirectionValidation?.valid, true);
  const modes = new Set(prepared.artDirectionPlans.map(p => p.effectMode));
  assert.deepEqual([...modes].sort(), ['DOMINANT', 'NONE', 'SUBTLE']);
  assert.equal(prepared.artDirectionValidation?.extendedDiversity.themeCohesionPreserved, true);
  assert.equal(prepared.artDirectionValidation?.extendedDiversity.uniqueVisualTreatments, 5);
  for (const slot of prepared.slots) {
    assert.deepEqual(detectMalformedMaterialInPrompt(slot.spec.prompt.text), []);
    if (slot.artDirection?.effectMode === 'NONE') {
      assert.doesNotMatch(slot.spec.prompt.text, /Creative effect \(/);
    } else {
      assert.match(slot.spec.prompt.text, /Creative effect \(/);
      assert.doesNotMatch(slot.spec.prompt.text, /\bVisual mechanism:/i);
    }
  }
});

test('CL04-01: redundancy pruning eliminates duplicate lighting and delivers >=400 B headroom on cinematic Artistic prompts', () => {
  const ctx = makeCtx({
    id: 'cl04_headroom',
    brand: 'The Ordinary',
    name: 'Hyaluronic Acid 2% + B5',
    category: 'Skincare',
    productType: 'serum',
    container: 'frosted glass dropper bottle',
    themeId: 'clinical-science',
    roles: ['artistic'],
  });
  const prepared = prepareDesignCampaignWithCreativeEffects({
    context: ctx,
    references: [makeRef('m_s_front', 'FRONT'), makeRef('m_s_pack', 'PACKAGING')],
    primaryMediaId: 'm_s_front',
    profile: LIVE_PROFILE,
    userIntent: { explicitRestrictions: ['no water droplets'] },
    creativeEffects: { enabled: true },
  });
  const slot = prepared.slots[0];
  const trace = slot.effectsCompilationTrace!;
  assert.ok(trace.remainingBudgetBytes >= 400, `expected >=400 B headroom, got ${trace.remainingBudgetBytes}`);
  assert.ok(trace.removedRedundantInstructions.some(r => r.startsWith('eff_cinematic_lighting:')));
  assert.ok(trace.removedRedundantInstructions.some(r => r.startsWith('dir_mechanism:')));
  assert.doesNotMatch(slot.spec.prompt.text, /Effect lighting:/);
  assert.match(slot.spec.prompt.text, /no water droplets/i);
  assert.match(slot.spec.prompt.text, /Creative effect \(Translucent Scientific Geometry\):/);
});

test('CL06-01: closure compiler v2.2.1 has distinct version and fingerprint from both v1, v2.1, and prior v2.2', () => {
  assert.equal(COMPILER_V2_VERSION, 'design-image-compiler.v2.1');
  assert.equal(COMPILER_V2_2_PREVIOUS_VERSION, 'design-image-compiler.v2.2-effects-experimental');
  assert.equal(COMPILER_V2_2_1_EFFECTS_VERSION, 'design-image-compiler.v2.2.1-effects-experimental');
  assert.notEqual(COMPILER_V2_2_EFFECTS_FINGERPRINT, COMPILER_IMPLEMENTATION_FINGERPRINT);

  // Verify Compiler v1 baseline callable and unchanged
  const ctx = makeCtx({
    id: 'cl06_v1_check',
    brand: 'Aurelia Lab',
    name: 'Barrier Serum',
    category: 'Skincare',
    productType: 'serum',
    container: 'frosted glass dropper bottle',
    themeId: 'clinical-science',
    roles: ['hero'],
  });
  const v21 = prepareDesignCampaign({
    context: ctx,
    references: [makeRef('m_v1', 'FRONT')],
    primaryMediaId: 'm_v1',
    profile: LIVE_PROFILE,
  });
  const payload: Omit<CompilerInput, 'inputDigest'> = {
    context: ctx,
    plan: v21.plan,
    bindings: [...v21.slots[0].bindings],
    slotId: v21.slots[0].slotId,
    modelProfileId: LIVE_PROFILE.id,
    workflowDigest: LIVE_PROFILE.workflowDigest,
    modelDigest: LIVE_PROFILE.modelDigest,
    limits: {
      maxPromptBytes: LIVE_PROFILE.maxPromptBytes,
      maxPromptTokens: LIVE_PROFILE.maxPromptBytes,
      constraintsVersion: 'design-image-baseline.v1',
    },
    inference: v21.slots[0].spec.inference,
  };
  const v1Spec = compileImagePromptV1({ ...payload, inputDigest: designDigest(payload) });
  assert.equal(v1Spec.prompt.compilerVersion, 'design-image-compiler.v1');
});
