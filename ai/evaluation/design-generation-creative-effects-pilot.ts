import { freeze } from '../src/generation-preparation/generation-spec';
import { designDigest, validateDesign, type Binding, type WorkerProfile } from '../src/design-generation/contract';
import type { CreativeContext } from '../src/design-generation/baseline-planner';
import {
  COMPILER_V2_2_EFFECTS_FINGERPRINT,
  COMPILER_V2_2_EFFECTS_VERSION,
  prepareDesignCampaignWithCreativeEffects,
  type AssetArtDirectionPlan,
  type CreativeEffectsCompilationTrace,
} from '../src/design-generation/creative-effects';
import type { AvailableReference } from '../src/design-generation/references';
import type { DesignThemeId } from '../src/design-generation/theme-dna';
import { utf8ByteLength } from '../src/design-generation/prompt/prompt-budget';

export const CINEMATIC_PILOT_ID = 'RECUT-DG-CINEMATIC-CAPABILITY-PILOT-01';
export const MIXED_TREATMENT_PLAN_ID = 'RECUT-DG-MIXED-TREATMENT-CAMPAIGN-PLAN-01';

export interface BaselineArtisticReferenceInput {
  readonly pairId: string;
  readonly benchmarkProductId: string;
  readonly productIdentity: string;
  readonly themeId: DesignThemeId;
  readonly seed: number;
  readonly context: CreativeContext;
  readonly references: readonly AvailableReference[];
  readonly primaryMediaId: string;
  readonly explicitRestrictions: readonly string[];
  readonly baselineV21: {
    readonly compilerVersion: string;
    readonly promptText: string;
    readonly promptBytes: number;
    readonly specDigest: string;
    readonly workerRequestDigest: string;
    readonly p05B3JobId: string;
    readonly p05B3WorkerEpoch: string;
    readonly p05B3OutputSha256: string;
    readonly p05B3OutputBytes: number;
    readonly referenceBindings: readonly Binding[];
  };
}

export interface CinematicPilotCandidate {
  readonly pilotCaseId: string;
  readonly baselinePairId: string;
  readonly benchmarkProductId: string;
  readonly productIdentity: string;
  readonly themeId: DesignThemeId;
  readonly effectiveRole: 'artistic';
  readonly seed: number;
  readonly baselineProvenance: BaselineArtisticReferenceInput['baselineV21'];
  readonly controlledVariableComparison: {
    readonly referencesIdentical: boolean;
    readonly referenceOrderIdentical: boolean;
    readonly seedIdentical: boolean;
    readonly resolutionIdentical: boolean;
    readonly samplingIdentical: boolean;
    readonly modelDigestIdentical: boolean;
    readonly workflowDigestIdentical: boolean;
    readonly changedVariables: readonly string[];
  };
  readonly artDirection: AssetArtDirectionPlan;
  readonly expectedVisualMechanism: {
    readonly visualTreatment: string;
    readonly artisticIntensity: string;
    readonly effectMode: string;
    readonly visualMetaphor: string | null;
    readonly primaryEffectLabel: string | null;
    readonly spatialInteraction: string | null;
    readonly productProtection: string;
  };
  readonly promptTextV22: string;
  readonly promptBytesV22: number;
  readonly promptDeltaBytes: number;
  readonly effectsCompilationTrace: CreativeEffectsCompilationTrace;
  readonly workerRequestPayload: {
    readonly protocol: 'design-worker.v1';
    readonly attemptId: string;
    readonly generationId: string;
    readonly slotId: string;
    readonly modelProfileId: string;
    readonly modelDigest: string;
    readonly workflowDigest: string;
    readonly inference: {
      readonly width: number;
      readonly height: number;
      readonly steps: number;
      readonly guidance: number;
      readonly sampler: string;
      readonly scheduler: string;
      readonly seed: number;
    };
    readonly prompt: {
      readonly text: string;
      readonly textDigest: string;
      readonly compilerVersion: string;
      readonly templateVersion: string;
      readonly constraintsVersion: string;
      readonly inputDigest: string;
    };
    readonly references: readonly Binding[];
    readonly specDigest: string;
    readonly requestDigest: string;
  };
}

export interface PilotEvaluationRubric {
  readonly rubricId: string;
  readonly independentFromP05B4: true;
  readonly artisticQualityDimensions: readonly { readonly id: string; readonly name: string; readonly scale: string; readonly guidance: string }[];
  readonly productFidelityDimensions: readonly { readonly id: string; readonly name: string; readonly scale: string; readonly guidance: string }[];
  readonly antiEffectBiasRule: string;
}

export interface CinematicCapabilityPilotBundle {
  readonly pilotId: string;
  readonly status: 'OFFLINE_PREPARED_NOT_EXECUTED';
  readonly gpuExecutionAuthorized: false;
  readonly interventionClassification: 'COMBINED_ART_DIRECTION_AND_COMPILER_V2_2_INTERVENTION';
  readonly interventionRationale: string;
  readonly workerEpochDiscontinuityPolicy: string;
  readonly experimentalCompilerVersion: string;
  readonly experimentalCompilerFingerprint: string;
  readonly workerProfileId: string;
  readonly candidates: readonly CinematicPilotCandidate[];
  readonly evaluationRubric: PilotEvaluationRubric;
  readonly bundleDigest: string;
}

export interface MixedTreatmentCampaignValidationPlan {
  readonly planId: string;
  readonly status: 'PLANNED_NOT_EXECUTED';
  readonly gpuExecutionAuthorized: false;
  readonly objective: string;
  readonly targetCampaignStructure: readonly {
    readonly semanticRole: string;
    readonly illustrativeTreatment: string;
    readonly illustrativeIntensity: string;
    readonly illustrativeEffectMode: string;
    readonly evidencePrecondition: string;
  }[];
  readonly validationQuestions: readonly string[];
  readonly authorizationGate: string;
}

export function buildPilotEvaluationRubric(): PilotEvaluationRubric {
  return freeze({
    rubricId: 'RECUT-DG-CINEMATIC-PILOT-RUBRIC-V1',
    independentFromP05B4: true,
    artisticQualityDimensions: [
      { id: 'AQ-01', name: 'Visual Metaphor Strength', scale: '1-5', guidance: 'Clarity and originality of the visual idea beyond a generic tabletop shot.' },
      { id: 'AQ-02', name: 'Effect Relevance', scale: '1-5', guidance: 'How naturally the visual mechanism fits the product category and Theme Visual DNA.' },
      { id: 'AQ-03', name: 'Cinematic Depth', scale: '1-5', guidance: 'Foreground/midground/background layering and three-dimensional studio atmosphere.' },
      { id: 'AQ-04', name: 'Material Interaction', scale: '1-5', guidance: 'Physical coherence of light, fabric, glass, or architectural material behavior.' },
      { id: 'AQ-05', name: 'Artistic Composition', scale: '1-5', guidance: 'Framing tension, negative space, focal hierarchy, and editorial polish.' },
      { id: 'AQ-06', name: 'Theme Adherence', scale: '1-5', guidance: 'Alignment with the selected Theme Visual DNA mood, palette, and visual language.' },
      { id: 'AQ-07', name: 'Overall Advertising Suitability', scale: '1-5', guidance: 'Readiness as a premium Beauty/Skincare advertising key visual.' },
    ],
    productFidelityDimensions: [
      { id: 'PF-01', name: 'Product Prominence', scale: '1-5', guidance: 'Product remains the unmistakable focal subject rather than buried by effects.' },
      { id: 'PF-02', name: 'Product Identity Preservation', scale: '1-5', guidance: 'Brand recognition, silhouette, and overall appearance match verified references.' },
      { id: 'PF-03', name: 'Geometry Preservation', scale: '1-5', guidance: 'Container proportions, cap/tin/tube shape, and contours remain undistorted.' },
      { id: 'PF-04', name: 'Label Preservation', scale: '1-5', guidance: 'Front typography and branding stay unobstructed, sharp, and color-true.' },
      { id: 'PF-05', name: 'User Restriction Adherence', scale: 'PASS/FAIL', guidance: 'Zero violation of explicit user restrictions (e.g., no water droplets) and zero fabricated claims/textures.' },
    ],
    antiEffectBiasRule:
      'More visual effects MUST NOT automatically increase scores. Artistic improvement is scored separately from Product Fidelity; any material Product Fidelity regression disqualifies an artistic gain.',
  });
}

export function buildMixedTreatmentCampaignValidationPlan(): MixedTreatmentCampaignValidationPlan {
  return freeze({
    planId: MIXED_TREATMENT_PLAN_ID,
    status: 'PLANNED_NOT_EXECUTED',
    gpuExecutionAuthorized: false,
    objective:
      'After the 3-image cinematic capability pilot evaluates whether FLUX executes richer cinematic conditioning faithfully, validate full campaign-level selective treatment diversity combining effect-free and effects-enabled assets under shared Theme Visual DNA.',
    targetCampaignStructure: [
      {
        semanticRole: 'hero',
        illustrativeTreatment: 'CREATIVE_EDITORIAL',
        illustrativeIntensity: 'EDITORIAL',
        illustrativeEffectMode: 'NONE',
        evidencePrecondition: '1+ confirmed product identity reference',
      },
      {
        semanticRole: 'packaging',
        illustrativeTreatment: 'CLEAN_COMMERCIAL',
        illustrativeIntensity: 'CLEAN',
        illustrativeEffectMode: 'NONE',
        evidencePrecondition: 'Verified PACKAGING reference (or Alternate Hero fallback without fabricated carton)',
      },
      {
        semanticRole: 'lifestyle',
        illustrativeTreatment: 'NATURAL_LIFESTYLE',
        illustrativeIntensity: 'CLEAN',
        illustrativeEffectMode: 'NONE',
        evidencePrecondition: '1+ identity reference (hand-free unless verified HUMAN_SCALE reference exists)',
      },
      {
        semanticRole: 'artistic',
        illustrativeTreatment: 'CINEMATIC_EFFECTS',
        illustrativeIntensity: 'CINEMATIC',
        illustrativeEffectMode: 'DOMINANT',
        evidencePrecondition: '1+ identity reference; strictly respects all user restrictions',
      },
      {
        semanticRole: 'texture',
        illustrativeTreatment: 'MACRO_SENSORY',
        illustrativeIntensity: 'EDITORIAL',
        illustrativeEffectMode: 'NONE',
        evidencePrecondition: 'Verified TEXTURE reference required; omit slot or disallow swatch when unavailable',
      },
    ],
    validationQuestions: [
      'Do effect-free editorial/commercial/lifestyle shots feel cohesive with the cinematic Artistic key visual under one Theme Visual DNA?',
      'Does selective effect activation prevent visual fatigue across a multi-asset campaign compared to applying effects to every slot?',
      'Do high-intensity effect-free CREATIVE_EDITORIAL assets achieve premium art-direction value without particles or optical effects?',
      'Are product identity, label legibility, and restriction compliance preserved across all five complementary treatments?',
    ],
    authorizationGate:
      'REQUIRES separate explicit operator GPU execution authorization after RECUT-DG-CINEMATIC-CAPABILITY-PILOT-01 review.',
  });
}

export function buildCinematicCapabilityPilotBundle(options: {
  readonly profile: WorkerProfile;
  readonly cases: readonly BaselineArtisticReferenceInput[];
}): CinematicCapabilityPilotBundle {
  const profile = validateDesign<WorkerProfile>('Profile', options.profile, 'worker');
  const candidates: CinematicPilotCandidate[] = options.cases.map((item, idx) => {
    const prepared = prepareDesignCampaignWithCreativeEffects({
      context: item.context,
      references: item.references,
      primaryMediaId: item.primaryMediaId,
      profile,
      baseSeed: item.seed,
      sampling: { steps: 16, guidance: 1, sampler: 'euler', scheduler: 'simple' },
      size: { width: 1024, height: 1024 },
      userIntent: item.explicitRestrictions.length > 0
        ? { explicitRestrictions: [...item.explicitRestrictions] }
        : undefined,
      creativeEffects: {
        enabled: true,
        preferredTreatmentBySlot: { artistic: 'CINEMATIC_EFFECTS' },
        preferredIntensityBySlot: { artistic: 'CINEMATIC' },
        preferredEffectModeBySlot: { artistic: 'DOMINANT' },
      },
    });

    const slot = prepared.slots.find(s => s.effectiveRole === 'artistic');
    if (!slot || !slot.artDirection || !slot.effectsCompilationTrace) {
      throw new Error(`PILOT_MISSING_ARTISTIC_SLOT:${item.benchmarkProductId}`);
    }

    const baseRefs = item.baselineV21.referenceBindings;
    const refsIdentical =
      slot.bindings.length === baseRefs.length
      && slot.bindings.every((b, i) =>
        b.mediaId === baseRefs[i].mediaId
        && b.sha256 === baseRefs[i].sha256
        && b.role === baseRefs[i].role,
      );
    const refOrderIdentical =
      refsIdentical && slot.bindings.every((b, i) => b.slot === baseRefs[i].slot);

    const attemptId = `pilot_cinematic_01_case_0${idx + 1}_${item.benchmarkProductId.toLowerCase()}`;
    const unsignedWorkerReq = {
      protocol: 'design-worker.v1' as const,
      attemptId,
      generationId: slot.spec.generationId,
      slotId: slot.spec.slotId,
      modelProfileId: slot.spec.modelProfileId,
      modelDigest: slot.spec.modelDigest,
      workflowDigest: slot.spec.workflowDigest,
      inference: slot.spec.inference,
      prompt: slot.spec.prompt,
      references: [...slot.spec.bindings],
      specDigest: slot.spec.specDigest,
    };

    const promptBytesV22 = utf8ByteLength(slot.spec.prompt.text);
    const art = slot.artDirection;

    return freeze({
      pilotCaseId: `CIN_PILOT_0${idx + 1}`,
      baselinePairId: item.pairId,
      benchmarkProductId: item.benchmarkProductId,
      productIdentity: item.productIdentity,
      themeId: item.themeId,
      effectiveRole: 'artistic' as const,
      seed: item.seed,
      baselineProvenance: item.baselineV21,
      controlledVariableComparison: {
        referencesIdentical: refsIdentical,
        referenceOrderIdentical: refOrderIdentical,
        seedIdentical: slot.spec.inference.seed === item.seed,
        resolutionIdentical: slot.spec.inference.width === 1024 && slot.spec.inference.height === 1024,
        samplingIdentical:
          slot.spec.inference.steps === 16
          && slot.spec.inference.guidance === 1
          && slot.spec.inference.sampler === 'euler'
          && slot.spec.inference.scheduler === 'simple',
        modelDigestIdentical: slot.spec.modelDigest === profile.modelDigest,
        workflowDigestIdentical: slot.spec.workflowDigest === profile.workflowDigest,
        changedVariables: [
          'art_direction_creative_effects_layer_v1',
          'compiler_v2.1_to_v2.2-effects-experimental',
          'asset_spec_scene_and_lighting_from_effects_plan',
          'prompt_text_and_digests',
        ],
      },
      artDirection: art,
      expectedVisualMechanism: {
        visualTreatment: art.visualTreatment,
        artisticIntensity: art.artisticIntensity,
        effectMode: art.effectMode,
        visualMetaphor: art.effectsPlan.visualMetaphor,
        primaryEffectLabel: art.effectsPlan.primaryEffect?.label ?? null,
        spatialInteraction: art.effectsPlan.spatialInteraction?.interactionDescription ?? null,
        productProtection: art.effectsPlan.productProtection.explicitProtectionStatement,
      },
      promptTextV22: slot.spec.prompt.text,
      promptBytesV22,
      promptDeltaBytes: promptBytesV22 - item.baselineV21.promptBytes,
      effectsCompilationTrace: slot.effectsCompilationTrace,
      workerRequestPayload: {
        ...unsignedWorkerReq,
        requestDigest: designDigest(unsignedWorkerReq),
      },
    });
  });

  const unsignedBundle = {
    pilotId: CINEMATIC_PILOT_ID,
    status: 'OFFLINE_PREPARED_NOT_EXECUTED' as const,
    gpuExecutionAuthorized: false as const,
    interventionClassification: 'COMBINED_ART_DIRECTION_AND_COMPILER_V2_2_INTERVENTION' as const,
    interventionRationale:
      'Condition B activates both the Creative Effects Layer (structured visual treatment, effect mechanism, spatial interaction, depth composition, and product protection) and the versioned experimental compiler (design-image-compiler.v2.2-effects-experimental), updating the Artistic AssetSpec scene/lighting accordingly. Therefore this pilot is classified honestly as a combined art-direction + compiler intervention rather than a pure effect-only ablation.',
    workerEpochDiscontinuityPolicy:
      'Baseline P05-B.3 outputs were generated under Worker epoch fe83e482272a4d14828c1af1e73c330d. If the Colab Worker restarts under a new workerEpoch before pilot execution, direct comparison against historical P05-B.3 PNGs carries a runtime-epoch discontinuity caveat; a separately authorized 6-image matched rerun (3 Condition A v2.1 + 3 Condition B v2.2 under the same epoch) is recommended if strict same-epoch isolation is required.',
    experimentalCompilerVersion: COMPILER_V2_2_EFFECTS_VERSION,
    experimentalCompilerFingerprint: COMPILER_V2_2_EFFECTS_FINGERPRINT,
    workerProfileId: profile.id,
    candidates,
    evaluationRubric: buildPilotEvaluationRubric(),
  };

  return freeze(structuredClone({ ...unsignedBundle, bundleDigest: designDigest(unsignedBundle) }));
}
