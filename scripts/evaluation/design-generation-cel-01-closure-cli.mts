import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import fluxProfileDoc from '../../ai/design-worker/flux3-int8-convrot-profile.json';
import { designDigest, validateDesign, type Binding, type WorkerProfile } from '../../ai/src/design-generation/contract';
import type { CreativeContext } from '../../ai/src/design-generation/baseline-planner';
import {
  COMPILER_V2_2_1_EFFECTS_VERSION,
  COMPILER_V2_2_EFFECTS_FINGERPRINT,
  COMPILER_V2_2_EFFECTS_REVISION,
  COMPILER_V2_2_EFFECTS_TEMPLATE_VERSION,
  COMPILER_V2_2_PREVIOUS_VERSION,
  detectMalformedMaterialInPrompt,
  prepareDesignCampaignWithCreativeEffects,
} from '../../ai/src/design-generation/creative-effects';
import { utf8ByteLength } from '../../ai/src/design-generation/prompt/prompt-budget';
import type { AvailableReference } from '../../ai/src/design-generation/references';
import type { DesignThemeId } from '../../ai/src/design-generation/theme-dna';
import { buildPilotEvaluationRubric } from '../../ai/evaluation/design-generation-creative-effects-pilot';

const REPO_ROOT = resolve(process.cwd());
const LIVE_PROFILE = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');
const CONFIRMED_P05_ROOT = 'C:/temp/recut-p05-benchmark-confirmed';
const P05_EXEC_MANIFEST = 'C:/temp/recut-p05-benchmark-execution/p05-b-full/p05b_full_20261219_084800/provenance/consolidated-output-manifest.json';
const ORIGINAL_CEL01_ROOT = 'C:/temp/recut-dg-cinematic-pilot-01';
const CLOSURE_ROOT = 'C:/temp/recut-dg-cinematic-pilot-01-closure';

const EXPERIMENTAL_SOURCE_FILES = [
  'ai/src/design-generation/creative-effects/types.ts',
  'ai/src/design-generation/creative-effects/taxonomy.ts',
  'ai/src/design-generation/creative-effects/theme-policy.ts',
  'ai/src/design-generation/creative-effects/material-semantics.ts',
  'ai/src/design-generation/creative-effects/mechanism-resolution.ts',
  'ai/src/design-generation/creative-effects/planner.ts',
  'ai/src/design-generation/creative-effects/validator.ts',
  'ai/src/design-generation/creative-effects/compiler-v2-2.ts',
  'ai/src/design-generation/creative-effects/prepare-experimental.ts',
  'ai/src/design-generation/creative-effects/index.ts',
] as const;

const TRANSITIVE_FROZEN_SOURCE_FILES = [
  'ai/src/design-generation/compiler.ts',
  'ai/src/design-generation/prepare-campaign.ts',
  'ai/src/design-generation/prompt/compilation-context.ts',
  'ai/src/design-generation/prompt/prompt-instructions.ts',
  'ai/src/design-generation/prompt/conflict-resolution.ts',
  'ai/src/design-generation/prompt/prompt-budget.ts',
  'ai/src/design-generation/prompt/prompt-renderer.ts',
  'ai/src/design-generation/prompt/semantic-alignment.ts',
  'ai/src/design-generation/prompt/semantic-invariants.ts',
  'ai/src/design-generation/theme-dna.ts',
  'ai/src/design-generation/references.ts',
] as const;

const TARGET_CASES = [
  {
    pilotCaseId: 'CIN_PILOT_01',
    pairId: 'P05_PAIR_03',
    benchmarkProductId: 'P01_SERUM',
    explicitRestrictions: ['no water droplets'],
    brand: 'The Ordinary',
    name: 'Hyaluronic Acid 2% + B5',
    category: 'Skincare' as const,
    productType: 'serum',
    container: 'frosted glass dropper bottle',
    themeId: 'clinical-science' as DesignThemeId,
  },
  {
    pilotCaseId: 'CIN_PILOT_02',
    pairId: 'P05_PAIR_06',
    benchmarkProductId: 'P02_SUNSCREEN',
    explicitRestrictions: [] as string[],
    brand: 'La Roche-Posay',
    name: 'Anthelios UVMune 400 SPF 50+ Hydrating Milk',
    category: 'Skincare' as const,
    productType: 'sunscreen',
    container: 'matte white and orange squeeze tube',
    themeId: 'optical-art' as DesignThemeId,
  },
  {
    pilotCaseId: 'CIN_PILOT_03',
    pairId: 'P05_PAIR_09',
    benchmarkProductId: 'P03_MOISTURIZER',
    explicitRestrictions: [] as string[],
    brand: 'NIVEA',
    name: 'Creme 150 mL',
    category: 'Skincare' as const,
    productType: 'moisturizer',
    container: 'Flat round blue aluminum tin',
    themeId: 'sculptural-luxury' as DesignThemeId,
  },
] as const;

function sha256File(filePath: string): { readonly sha256: string; readonly sizeBytes: number } {
  const buf = readFileSync(filePath);
  return {
    sha256: createHash('sha256').update(buf).digest('hex'),
    sizeBytes: buf.byteLength,
  };
}

function writeJson(filePath: string, value: unknown): void {
  writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildContext(cfg: (typeof TARGET_CASES)[number]): CreativeContext {
  const id = `cinematic_pilot_01_closure_${cfg.benchmarkProductId.toLowerCase()}`;
  const settings: CreativeContext['settings'] = {
    themeId: cfg.themeId,
    requestedRoles: ['artistic'],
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
      projectId: 'proj_cinematic_pilot_01_closure',
      productId: cfg.benchmarkProductId,
      version: 1,
      facts: {
        brand: cfg.brand,
        name: cfg.name,
        category: cfg.category,
        productType: cfg.productType,
        summary: `${cfg.brand} ${cfg.name} (${cfg.container})`,
        benefits: [],
        usps: [],
        ingredients: [],
        claims: [],
        useCases: ['daily skincare'],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'baseline',
        modelVersion: 'p05-confirmed-product-evidence',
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
    visualFacts: [{ factId: 'vf_container', field: 'container', value: cfg.container }],
    approvedFacts: [],
    settings,
  };
}

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out.sort();
}

function main(): void {
  if (existsSync(CLOSURE_ROOT)) {
    throw new Error(`CLOSURE_ROOT_ALREADY_EXISTS:${CLOSURE_ROOT}`);
  }

  // Read-only inputs from frozen P05 and original CEL-01
  const p05Exp = JSON.parse(readFileSync(`${CONFIRMED_P05_ROOT}/manifests/experiment.json`, 'utf8')) as {
    manifestDigest: string;
    products: { benchmarkProductId: string; productIdentity: string }[];
    entries: {
      pairId: string;
      conditionId: string;
      benchmarkProductId: string;
      themeId: DesignThemeId;
      seed: number;
      compilerVersion: string;
      promptText: string;
      promptBytes: number;
      generationSpecDigest: string;
      referenceBindings: Binding[];
      workerRequestPreview: { requestDigest: string };
    }[];
  };
  const p05Freeze = JSON.parse(readFileSync(`${CONFIRMED_P05_ROOT}/manifests/freeze-manifest.json`, 'utf8')) as {
    freezeDigest: string;
  };
  const p05RefManifest = JSON.parse(readFileSync(`${CONFIRMED_P05_ROOT}/manifests/reference-manifest.json`, 'utf8')) as {
    mediaId: string;
    benchmarkProductId: string;
    derivativeSha256: string;
    originalSha256: string;
    derivativePath: string;
  }[];
  const p05Exec = JSON.parse(readFileSync(P05_EXEC_MANIFEST, 'utf8')) as {
    outputs: {
      pairId: string;
      conditionId: string;
      attemptId: string;
      workerEpoch: string;
      outputSha256: string;
      outputBytes: number;
    }[];
  };
  const origCel01ManifestPath = `${ORIGINAL_CEL01_ROOT}/pilot-manifest.json`;
  const origCel01FileInfo = sha256File(origCel01ManifestPath);
  const origCel01 = JSON.parse(readFileSync(origCel01ManifestPath, 'utf8')) as {
    bundleDigest: string;
    candidates: {
      pilotCaseId: string;
      promptTextV22: string;
      promptBytesV22: number;
      workerRequestPayload: { requestDigest: string; attemptId: string };
    }[];
  };

  const refByMedia = new Map(p05RefManifest.map(r => [r.mediaId, r]));

  for (const sub of ['requests', 'prompts', 'traces', 'provenance', 'validation', 'evaluation', 'reports']) {
    mkdirSync(resolve(CLOSURE_ROOT, sub), { recursive: true });
  }

  // Build FILE_BYTES source provenance
  const experimentalUnitDigests: Record<string, { sha256: string; sizeBytes: number }> = {};
  for (const rel of EXPERIMENTAL_SOURCE_FILES) {
    experimentalUnitDigests[rel] = sha256File(resolve(REPO_ROOT, rel));
  }
  const transitiveFrozenUnitDigests: Record<string, { sha256: string; sizeBytes: number }> = {};
  for (const rel of TRANSITIVE_FROZEN_SOURCE_FILES) {
    transitiveFrozenUnitDigests[rel] = sha256File(resolve(REPO_ROOT, rel));
  }
  const experimentalSourceByteDigest = designDigest(experimentalUnitDigests);
  const transitiveFrozenSourceByteDigest = designDigest(transitiveFrozenUnitDigests);

  const compilerSourceProvenance = {
    provenanceCaptureMode: 'FILE_BYTES',
    previousExperimentalVersion: COMPILER_V2_2_PREVIOUS_VERSION,
    closureExperimentalVersion: COMPILER_V2_2_1_EFFECTS_VERSION,
    templateVersion: COMPILER_V2_2_EFFECTS_TEMPLATE_VERSION,
    revision: COMPILER_V2_2_EFFECTS_REVISION,
    policyFingerprint: COMPILER_V2_2_EFFECTS_FINGERPRINT,
    policyFingerprintNote: 'Manually maintained policy digest; distinct from FILE_BYTES sourceByteDigest below.',
    experimentalSourceByteDigest,
    transitiveFrozenSourceByteDigest,
    combinedSourceByteDigest: designDigest({ experimentalSourceByteDigest, transitiveFrozenSourceByteDigest }),
    experimentalUnitDigests,
    transitiveFrozenUnitDigests,
    workerProfileSha256: sha256File(resolve(REPO_ROOT, 'ai/design-worker/flux3-int8-convrot-profile.json')).sha256,
  };
  writeJson(resolve(CLOSURE_ROOT, 'provenance/compiler-source-provenance.json'), compilerSourceProvenance);

  const referenceIntegrityRecords: unknown[] = [];
  const baselineMappingRecords: unknown[] = [];
  const semanticConsistencyRecords: unknown[] = [];
  const controlledVariableAuditRecords: unknown[] = [];
  const manifestCandidates: unknown[] = [];

  for (const [idx, cfg] of TARGET_CASES.entries()) {
    const p05Entry = p05Exp.entries.find(e => e.pairId === cfg.pairId && e.conditionId === 'CONDITION_B_V2_1');
    if (!p05Entry) throw new Error(`MISSING_P05_ENTRY:${cfg.pairId}`);
    const p05ExecRec = p05Exec.outputs.find(o => o.pairId === cfg.pairId && o.conditionId === 'CONDITION_B_V2_1');
    if (!p05ExecRec) throw new Error(`MISSING_P05_EXEC:${cfg.pairId}`);
    const cel01Rec = origCel01.candidates.find(c => c.pilotCaseId === cfg.pilotCaseId);
    if (!cel01Rec) throw new Error(`MISSING_CEL01_CAND:${cfg.pilotCaseId}`);
    const productRec = p05Exp.products.find(p => p.benchmarkProductId === cfg.benchmarkProductId);

    // Verify exact on-disk derivative PNG bytes & hashes (zero regeneration or re-encoding!)
    const refs: AvailableReference[] = [];
    const verifiedDiskRefs: {
      slot: number;
      mediaId: string;
      role: Binding['role'];
      derivativeAssetId: string;
      derivativePath: string;
      originalSha256: string;
      expectedDerivativeSha256: string;
      actualDiskSha256: string;
      actualDiskBytes: number;
      sha256Match: boolean;
      withinSingleRefLimit: boolean;
    }[] = [];

    for (const binding of p05Entry.referenceBindings) {
      const m = refByMedia.get(binding.mediaId);
      if (!m) throw new Error(`MISSING_REF_MANIFEST:${binding.mediaId}`);
      const disk = sha256File(m.derivativePath);
      if (disk.sha256 !== binding.sha256 || disk.sha256 !== m.derivativeSha256) {
        throw new Error(`REFERENCE_HASH_MISMATCH:${binding.mediaId}`);
      }
      if (disk.sizeBytes > LIVE_PROFILE.maxReferenceBytes) {
        throw new Error(`REFERENCE_SIZE_EXCEEDS_LIMIT:${binding.mediaId}:${disk.sizeBytes}`);
      }
      verifiedDiskRefs.push({
        slot: binding.slot,
        mediaId: binding.mediaId,
        role: binding.role,
        derivativeAssetId: binding.derivativeAssetId,
        derivativePath: m.derivativePath,
        originalSha256: m.originalSha256,
        expectedDerivativeSha256: binding.sha256,
        actualDiskSha256: disk.sha256,
        actualDiskBytes: disk.sizeBytes,
        sha256Match: true,
        withinSingleRefLimit: disk.sizeBytes <= LIVE_PROFILE.maxReferenceBytes,
      });
      refs.push({
        derivativeAssetId: binding.derivativeAssetId,
        derivativeSha256: disk.sha256,
        sizeBytes: disk.sizeBytes,
        metadata: {
          mediaId: binding.mediaId,
          sha256: disk.sha256,
          roles: [binding.role],
          quality: 'USABLE',
          identityMatch: 'MATCH',
          evidence: [],
        },
      });
    }

    const aggregateRefBytes = verifiedDiskRefs.reduce((acc, r) => acc + r.actualDiskBytes, 0);
    if (aggregateRefBytes > LIVE_PROFILE.maxTotalReferenceBytes) {
      throw new Error(`AGGREGATE_REF_SIZE_EXCEEDS_LIMIT:${cfg.pilotCaseId}:${aggregateRefBytes}`);
    }

    referenceIntegrityRecords.push({
      pilotCaseId: cfg.pilotCaseId,
      benchmarkProductId: cfg.benchmarkProductId,
      referenceCount: verifiedDiskRefs.length,
      aggregateRefBytes,
      maxTotalReferenceBytes: LIVE_PROFILE.maxTotalReferenceBytes,
      withinAggregateLimit: aggregateRefBytes <= LIVE_PROFILE.maxTotalReferenceBytes,
      references: verifiedDiskRefs,
    });

    const context = buildContext(cfg);
    const prepared = prepareDesignCampaignWithCreativeEffects({
      context,
      references: refs,
      primaryMediaId: p05Entry.referenceBindings[0].mediaId,
      profile: LIVE_PROFILE,
      baseSeed: p05Entry.seed,
      sampling: { steps: 16, guidance: 1, sampler: 'euler', scheduler: 'simple' },
      size: { width: 1024, height: 1024 },
      userIntent: cfg.explicitRestrictions.length > 0
        ? { explicitRestrictions: [...cfg.explicitRestrictions] }
        : undefined,
      creativeEffects: {
        enabled: true,
        preferredTreatmentBySlot: { artistic: 'CINEMATIC_EFFECTS' },
        preferredIntensityBySlot: { artistic: 'CINEMATIC' },
        preferredEffectModeBySlot: { artistic: 'DOMINANT' },
      },
    });

    const slot = prepared.slots[0];
    if (!slot || !slot.artDirection || !slot.effectsCompilationTrace) {
      throw new Error(`CLOSURE_MISSING_SLOT:${cfg.pilotCaseId}`);
    }

    // Fresh closure administrative attemptId (never reusing historical P05 or CEL-01 attempt IDs)
    const closureAttemptId = `pilot_cinematic_01_closure_case_0${idx + 1}_${cfg.benchmarkProductId.toLowerCase()}`;
    const frozenGenerationPayload = {
      protocol: 'design-worker.v1' as const,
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
    const requestDigest = designDigest({ ...frozenGenerationPayload, attemptId: closureAttemptId });
    const requestDoc = {
      pilotCaseId: cfg.pilotCaseId,
      closureStatus: 'FROZEN_OFFLINE_NOT_EXECUTED',
      frozenGenerationPayload,
      futureExecutionEnvelope: {
        proposedAttemptId: closureAttemptId,
        workerEpoch: 'UNASSIGNED_PENDING_LIVE_AUTHORIZATION',
        submittedAt: null,
        note: 'Administrative execution fields populated only when CEL-02 live GPU execution is explicitly authorized.',
      },
      requestDigest,
    };

    const promptBytesClosure = utf8ByteLength(slot.spec.prompt.text);
    const malformedInPrompt = detectMalformedMaterialInPrompt(slot.spec.prompt.text);
    const hasLegacyVisualMechanismLine = /\bVisual mechanism:\s/i.test(slot.spec.prompt.text);
    const hasRefractiveLeakOnFabric =
      cfg.themeId === 'sculptural-luxury' && /\bagainst\s+refractive\s+light\b/i.test(slot.spec.prompt.text);

    if (malformedInPrompt.length > 0 || hasLegacyVisualMechanismLine || hasRefractiveLeakOnFabric) {
      throw new Error(`SEMANTIC_CONSISTENCY_FAILED:${cfg.pilotCaseId}`);
    }

    writeJson(resolve(CLOSURE_ROOT, `requests/${cfg.pilotCaseId}.json`), requestDoc);
    writeFileSync(resolve(CLOSURE_ROOT, `prompts/${cfg.pilotCaseId}.txt`), `${slot.spec.prompt.text}\n`, 'utf8');
    writeJson(resolve(CLOSURE_ROOT, `traces/${cfg.pilotCaseId}.json`), {
      pilotCaseId: cfg.pilotCaseId,
      benchmarkProductId: cfg.benchmarkProductId,
      artDirection: slot.artDirection,
      effectsCompilationTrace: slot.effectsCompilationTrace,
      compilationTrace: slot.compilationTrace,
      selectionTrace: slot.selectionTrace,
    });

    baselineMappingRecords.push({
      pilotCaseId: cfg.pilotCaseId,
      originalP05PairId: cfg.pairId,
      benchmarkProductId: cfg.benchmarkProductId,
      productIdentity: productRec?.productIdentity ?? `${cfg.brand} ${cfg.name}`,
      themeId: cfg.themeId,
      effectiveRole: 'artistic',
      seed: p05Entry.seed,
      v21Baseline: {
        compilerVersion: p05Entry.compilerVersion,
        promptBytes: p05Entry.promptBytes,
        specDigest: p05Entry.generationSpecDigest,
        workerRequestDigest: p05Entry.workerRequestPreview.requestDigest,
        p05B3AttemptId: p05ExecRec.attemptId,
        p05B3WorkerEpoch: p05ExecRec.workerEpoch,
        p05B3OutputSha256: p05ExecRec.outputSha256,
        p05B3OutputBytes: p05ExecRec.outputBytes,
      },
      cel01PreviousExperimental: {
        compilerVersion: COMPILER_V2_2_PREVIOUS_VERSION,
        promptBytes: cel01Rec.promptBytesV22,
        attemptId: cel01Rec.workerRequestPayload.attemptId,
        requestDigest: cel01Rec.workerRequestPayload.requestDigest,
      },
      cel01Closure: {
        compilerVersion: COMPILER_V2_2_1_EFFECTS_VERSION,
        promptBytes: promptBytesClosure,
        remainingHeadroomBytes: LIVE_PROFILE.maxPromptBytes - promptBytesClosure,
        proposedAttemptId: closureAttemptId,
        requestDigest,
      },
    });

    semanticConsistencyRecords.push({
      pilotCaseId: cfg.pilotCaseId,
      benchmarkProductId: cfg.benchmarkProductId,
      themeId: cfg.themeId,
      mechanismResolution: slot.effectsCompilationTrace.mechanismResolution,
      materialTraces: slot.effectsCompilationTrace.materialTraces,
      malformedMaterialsDetected: malformedInPrompt,
      staleLegacyMechanismDetected: hasLegacyVisualMechanismLine,
      mandatoryInvariantsPassed: slot.compilationTrace.mandatoryInvariants.passed,
      removedRedundantInstructions: slot.effectsCompilationTrace.removedRedundantInstructions,
      compressedInstructions: slot.effectsCompilationTrace.compressedInstructions,
      removedOptionalInstructions: slot.effectsCompilationTrace.removedOptionalInstructions,
      promptBytesV21: p05Entry.promptBytes,
      promptBytesCel01: cel01Rec.promptBytesV22,
      promptBytesClosure,
      remainingHeadroomBytes: LIVE_PROFILE.maxPromptBytes - promptBytesClosure,
      status: 'PASS',
    });

    const refsExact =
      slot.bindings.length === p05Entry.referenceBindings.length
      && slot.bindings.every((b, i) =>
        b.slot === p05Entry.referenceBindings[i].slot
        && b.mediaId === p05Entry.referenceBindings[i].mediaId
        && b.role === p05Entry.referenceBindings[i].role
        && b.sha256 === p05Entry.referenceBindings[i].sha256,
      );

    controlledVariableAuditRecords.push({
      pilotCaseId: cfg.pilotCaseId,
      classification: 'EXPLORATORY_COMBINED_ART_DIRECTION_INTERVENTION',
      unchangedGenerationDefiningLocks: {
        productIdentity: true,
        referenceMediaIdsAndOrder: refsExact,
        referenceDerivativeSha256AndBytes: true,
        themeId: slot.artDirection.themeId === p05Entry.themeId,
        effectiveRole: slot.effectiveRole === 'artistic',
        seed: slot.spec.inference.seed === p05Entry.seed,
        modelProfileId: slot.spec.modelProfileId === LIVE_PROFILE.id,
        modelDigest: slot.spec.modelDigest === LIVE_PROFILE.modelDigest,
        workflowDigest: slot.spec.workflowDigest === LIVE_PROFILE.workflowDigest,
        resolution: slot.spec.inference.width === 1024 && slot.spec.inference.height === 1024,
        sampling:
          slot.spec.inference.steps === 16
          && slot.spec.inference.guidance === 1
          && slot.spec.inference.sampler === 'euler'
          && slot.spec.inference.scheduler === 'simple',
      },
      authorizedExperimentalChanges: [
        'visual_treatment_and_creative_effects_layer_v1',
        'unified_creative_mechanism_resolution',
        'material_semantic_compatibility_normalization',
        'experimental_compiler_v2.2.1-effects-experimental',
        'prompt_text_and_digests',
      ],
      administrativeFieldsDistinctFromGenerationPayload: [
        'proposedAttemptId',
        'workerEpoch (unassigned)',
        'submittedAt (null)',
      ],
      allLocksVerified: refsExact,
    });

    manifestCandidates.push({
      pilotCaseId: cfg.pilotCaseId,
      baselinePairId: cfg.pairId,
      benchmarkProductId: cfg.benchmarkProductId,
      productIdentity: productRec?.productIdentity ?? `${cfg.brand} ${cfg.name}`,
      themeId: cfg.themeId,
      effectiveRole: 'artistic',
      seed: p05Entry.seed,
      referenceCount: slot.bindings.length,
      referenceDigests: slot.bindings.map(b => b.sha256),
      dominantMechanism: slot.effectsCompilationTrace.mechanismResolution?.resolvedDominantMechanism,
      resolutionOutcome: slot.effectsCompilationTrace.mechanismResolution?.outcome,
      supportingMechanisms: slot.effectsCompilationTrace.mechanismResolution?.retainedSupportingMechanisms,
      promptBytesV21: p05Entry.promptBytes,
      promptBytesCel01: cel01Rec.promptBytesV22,
      promptBytesClosure,
      remainingHeadroomBytes: LIVE_PROFILE.maxPromptBytes - promptBytesClosure,
      requestDigest,
      requestFile: `requests/${cfg.pilotCaseId}.json`,
      promptFile: `prompts/${cfg.pilotCaseId}.txt`,
      traceFile: `traces/${cfg.pilotCaseId}.json`,
    });
  }

  writeJson(resolve(CLOSURE_ROOT, 'provenance/baseline-mapping.json'), baselineMappingRecords);
  writeJson(resolve(CLOSURE_ROOT, 'provenance/reference-integrity.json'), referenceIntegrityRecords);
  writeJson(resolve(CLOSURE_ROOT, 'validation/semantic-consistency.json'), semanticConsistencyRecords);
  writeJson(resolve(CLOSURE_ROOT, 'validation/controlled-variable-audit.json'), controlledVariableAuditRecords);
  writeJson(resolve(CLOSURE_ROOT, 'evaluation/evaluation-rubric.json'), buildPilotEvaluationRubric());

  // Offline Python FluxProfile + ComfyUI graph + size limits validation (0 network, 0 GPU)
  const pyCode = [
    'import json, pathlib, sys',
    'sys.path.insert(0, str(pathlib.Path("ai/design-worker").resolve()))',
    'from workflow import FluxProfile',
    'profile_doc = json.loads(pathlib.Path("ai/design-worker/flux3-int8-convrot-profile.json").read_text(encoding="utf-8"))',
    'profile = FluxProfile(profile_doc, simulation=False)',
    'caps = profile.capabilities',
    'root = pathlib.Path(sys.argv[1])',
    'ref_integrity = {r["pilotCaseId"]: r for r in json.loads((root / "provenance/reference-integrity.json").read_text(encoding="utf-8"))}',
    'results = []',
    'for cid in ["CIN_PILOT_01", "CIN_PILOT_02", "CIN_PILOT_03"]:',
    '    doc = json.loads((root / f"requests/{cid}.json").read_text(encoding="utf-8"))',
    '    p = doc["frozenGenerationPayload"]',
    '    ri = ref_integrity[cid]',
    '    assert len(p["prompt"]["text"].encode("utf-8")) <= caps["maxPromptBytes"]',
    '    assert 1 <= len(p["references"]) <= caps["maxReferences"]',
    '    assert all(r["actualDiskBytes"] <= caps["maxReferenceBytes"] for r in ri["references"])',
    '    assert ri["aggregateRefBytes"] <= caps["maxTotalReferenceBytes"]',
    '    worker_req = {',
    '        "profileId": p["modelProfileId"],',
    '        "modelDigest": p["modelDigest"],',
    '        "workflowDigest": p["workflowDigest"],',
    '        "inference": p["inference"],',
    '        "prompt": p["prompt"]["text"],',
    '        "references": [{"slot": r["slot"], "role": r["role"], "sha256": r["sha256"]} for r in p["references"]],',
    '    }',
    '    profile.verify_request(worker_req)',
    '    fnames = [f"staged_ref_{r[\'slot\']}.png" for r in p["references"]]',
    '    graph, out_node = profile.compile(worker_req, fnames, "recut_closure_check")',
    '    results.append({"pilotCaseId": cid, "valid": True, "graphCompiled": True, "outputNode": out_node, "nodeCount": len(graph), "promptBytes": len(p["prompt"]["text"].encode("utf-8")), "refCount": len(p["references"]), "aggregateRefBytes": ri["aggregateRefBytes"], "seed": p["inference"]["seed"]})',
    'print(json.dumps({"status": "PASS", "candidateRequests": 3, "offlineValidatedRequests": len(results), "liveSubmittedRequests": 0, "gpuExecutions": 0, "profileLimitsVerified": {"maxPromptBytes": caps["maxPromptBytes"], "maxReferences": caps["maxReferences"], "maxReferenceBytes": caps["maxReferenceBytes"], "maxTotalReferenceBytes": caps["maxTotalReferenceBytes"]}, "cases": results}))',
  ].join('\n');

  const pyResult = JSON.parse(execFileSync('python', ['-B', '-c', pyCode, CLOSURE_ROOT], { encoding: 'utf8' }));
  writeJson(resolve(CLOSURE_ROOT, 'validation/offline-worker-validation.json'), pyResult);

  // Verify original P05 benchmark dry-run (read-only) & original CEL-01 bundle preservation
  const p05DryRunOut = execFileSync(
    'node',
    ['--import', 'tsx', 'scripts/evaluation/design-generation-p05-cli.mts', 'dry-run', '--artifact-root', CONFIRMED_P05_ROOT],
    { encoding: 'utf8' },
  );
  const p05DryRun = JSON.parse(p05DryRunOut);
  const benchmarkPreservation = {
    originalP05Root: CONFIRMED_P05_ROOT,
    originalP05ManifestDigest: p05Exp.manifestDigest,
    originalP05FreezeDigest: p05Freeze.freezeDigest,
    originalP05DryRun: p05DryRun,
    originalCel01Root: ORIGINAL_CEL01_ROOT,
    originalCel01BundleDigest: origCel01.bundleDigest,
    originalCel01ManifestFileSha256: origCel01FileInfo.sha256,
    originalCel01PreservedReadOnly: true,
  };
  writeJson(resolve(CLOSURE_ROOT, 'validation/benchmark-preservation.json'), benchmarkPreservation);

  // Write concise human-readable report inside closure bundle
  const mdLines = [
    '# RECUT-DG-CEL-01-CLOSURE — Frozen Pilot Bundle Summary',
    '',
    `- **Classification:** \`EXPLORATORY_COMBINED_ART_DIRECTION_INTERVENTION\``,
    `- **Closure Compiler Version:** \`${COMPILER_V2_2_1_EFFECTS_VERSION}\``,
    `- **Previous Experimental Version:** \`${COMPILER_V2_2_PREVIOUS_VERSION}\``,
    `- **Policy Fingerprint:** \`${COMPILER_V2_2_EFFECTS_FINGERPRINT}\``,
    `- **Experimental Source-Byte Digest (FILE_BYTES):** \`${experimentalSourceByteDigest}\``,
    `- **GPU Execution Authorized:** \`false\` (\`0\` live submissions, \`0\` GPU runs)`,
    '',
    '## Frozen Candidates',
    '',
    '| Candidate | Product | Theme | Seed | v2.1 B | CEL-01 B | Closure B | Headroom B | Dominant Mechanism | Resolution |',
    '|---|---|---|---:|---:|---:|---:|---:|---|---|',
    ...(manifestCandidates as {
      pilotCaseId: string;
      benchmarkProductId: string;
      themeId: string;
      seed: number;
      promptBytesV21: number;
      promptBytesCel01: number;
      promptBytesClosure: number;
      remainingHeadroomBytes: number;
      dominantMechanism: string;
      resolutionOutcome: string;
    }[]).map(
      c =>
        `| ${c.pilotCaseId} | ${c.benchmarkProductId} | ${c.themeId} | ${c.seed} | ${c.promptBytesV21} | ${c.promptBytesCel01} | ${c.promptBytesClosure} | ${c.remainingHeadroomBytes} | ${c.dominantMechanism} | ${c.resolutionOutcome} |`,
    ),
    '',
  ];
  writeFileSync(resolve(CLOSURE_ROOT, 'reports/CEL-01-CLOSURE-REPORT.md'), mdLines.join('\n'), 'utf8');

  const manifestPayload = {
    bundleId: 'RECUT-DG-CINEMATIC-PILOT-01-CLOSURE',
    task: 'RECUT-DG-CEL-01-CLOSURE',
    status: 'FROZEN_OFFLINE_NOT_EXECUTED',
    classification: 'EXPLORATORY_COMBINED_ART_DIRECTION_INTERVENTION',
    gpuExecutionAuthorized: false,
    productionActivation: 'DISABLED',
    compiler: {
      previousExperimentalVersion: COMPILER_V2_2_PREVIOUS_VERSION,
      closureExperimentalVersion: COMPILER_V2_2_1_EFFECTS_VERSION,
      templateVersion: COMPILER_V2_2_EFFECTS_TEMPLATE_VERSION,
      revision: COMPILER_V2_2_EFFECTS_REVISION,
      policyFingerprint: COMPILER_V2_2_EFFECTS_FINGERPRINT,
      experimentalSourceByteDigest,
      transitiveFrozenSourceByteDigest,
    },
    workerProfileId: LIVE_PROFILE.id,
    candidates: manifestCandidates,
  };
  const manifestDigest = designDigest(manifestPayload);
  writeJson(resolve(CLOSURE_ROOT, 'manifest.json'), { ...manifestPayload, manifestDigest });

  // Compute checksums.sha256 over all persisted files except freeze.json & checksums.sha256
  const allFilesBeforeFreeze = walkFiles(CLOSURE_ROOT);
  const fileDigests: Record<string, { sha256: string; sizeBytes: number }> = {};
  const checksumLines: string[] = [];
  for (const abs of allFilesBeforeFreeze) {
    const rel = relative(CLOSURE_ROOT, abs).replaceAll('\\', '/');
    const info = sha256File(abs);
    fileDigests[rel] = info;
    checksumLines.push(`${info.sha256}  ${rel}`);
  }
  const freezePayload = {
    bundleId: 'RECUT-DG-CINEMATIC-PILOT-01-CLOSURE',
    manifestDigest,
    fileCount: Object.keys(fileDigests).length,
    experimentalSourceByteDigest,
    transitiveFrozenSourceByteDigest,
    fileDigests,
  };
  const freezeDigest = designDigest(freezePayload);
  writeJson(resolve(CLOSURE_ROOT, 'freeze.json'), { ...freezePayload, freezeDigest });
  const freezeFileInfo = sha256File(resolve(CLOSURE_ROOT, 'freeze.json'));
  checksumLines.push(`${freezeFileInfo.sha256}  freeze.json`);
  writeFileSync(resolve(CLOSURE_ROOT, 'checksums.sha256'), `${checksumLines.join('\n')}\n`, 'utf8');

  // Independent post-write disk re-read verification!
  const persistedChecksums = readFileSync(resolve(CLOSURE_ROOT, 'checksums.sha256'), 'utf8')
    .trim()
    .split('\n')
    .map(line => {
      const [expectedHash, relPath] = line.trim().split(/\s{2,}/);
      return { expectedHash, relPath };
    });

  let verifiedDiskFileCount = 0;
  for (const { expectedHash, relPath } of persistedChecksums) {
    const abs = resolve(CLOSURE_ROOT, relPath);
    if (!existsSync(abs) || !statSync(abs).isFile()) {
      throw new Error(`FREEZE_VERIFY_MISSING:${relPath}`);
    }
    const actual = sha256File(abs).sha256;
    if (actual !== expectedHash) {
      throw new Error(`FREEZE_VERIFY_MISMATCH:${relPath}`);
    }
    verifiedDiskFileCount += 1;
  }

  // Confirm original CEL-01 manifest remained byte-identical
  const origCel01After = sha256File(origCel01ManifestPath).sha256;
  if (origCel01After !== origCel01FileInfo.sha256) {
    throw new Error('ORIGINAL_CEL01_MUTATED');
  }

  console.log(JSON.stringify({
    status: 'FROZEN_AND_VERIFIED',
    artifactRoot: CLOSURE_ROOT,
    manifestDigest,
    freezeDigest,
    experimentalSourceByteDigest,
    transitiveFrozenSourceByteDigest,
    verifiedDiskFileCount,
    originalCel01PreservedSha256: origCel01After,
    originalP05DryRun: p05DryRun,
    offlineWorkerValidation: pyResult,
    candidates: manifestCandidates,
  }, null, 2));
}

main();
