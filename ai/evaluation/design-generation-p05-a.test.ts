import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import sharp from 'sharp';
import fluxProfileDoc from '../design-worker/flux3-int8-convrot-profile.json';
import type { CreativeContext, RequestedRole } from '../src/design-generation/baseline-planner';
import type { DesignThemeId } from '../src/design-generation/baseline-themes';
import { designDigest, validateDesign, type WorkerProfile } from '../src/design-generation/contract';
import { buildValidatedEvidencePool } from '../src/design-generation/evidence/evidence-pool';
import {
  buildBlindEvaluationPackage,
  summarizeBlindReviewResults,
} from './design-generation-p05/evaluation-protocol';
import {
  buildCounterbalancedExecutionPlan,
  planRecoveryAction,
  runOfflineExecutionDryRun,
  type PersistedAttemptRecord,
} from './design-generation-p05/execution-preflight';
import {
  buildControlledExperimentBundle,
  computeCompilerSourceProvenance,
  V1_SOURCE_FILES,
  V21_SOURCE_FILES,
  type BenchmarkProductExperimentInput,
} from './design-generation-p05/experiment-builder';
import {
  validateCompilerPairIntegrity,
  type ConditionOutcomeForPair,
} from './design-generation-p05/pair-integrity';
import {
  auditProductIndependence,
  type AuthorizedExclusionInventory,
  type CandidateProductInput,
} from './design-generation-p05/product-selection';
import {
  prepareReferenceDerivativeFromBuffer,
  prepareReferenceDerivativeFromReader,
} from './design-generation-p05/reference-preparation';

const liveProfile = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');

const sampleInventory: AuthorizedExclusionInventory = {
  inventoryVersion: 'excl-test-v1',
  trainingProductIdentities: ['brandx glow serum'],
  trainingSkus: ['SKU-TRAIN-001'],
  trainingSourceSha256s: ['a'.repeat(64)],
  trainingTargetSha256s: ['b'.repeat(64)],
  trainingNearDuplicateDigests: ['c'.repeat(64)],
  humanGoldProductIdentities: ['goldbrand barrier cream'],
  humanGoldSkus: ['SKU-GOLD-001'],
  humanGoldSourceSha256s: ['d'.repeat(64)],
  historicalTuningProductIdentities: ['good molecules discoloration correcting serum'],
  historicalTuningBrands: ['good molecules'],
};

async function makePng(r: number, g: number, b: number, width = 128, height = 128): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r, g, b } } }).png().toBuffer();
}

function makeCtx(id: string, themeId: DesignThemeId = 'clinical-science', roles: RequestedRole[] = ['hero']): CreativeContext {
  const settings: CreativeContext['settings'] = {
    themeId,
    requestedRoles: roles,
    includeContent: false,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
  };
  const digest = designDigest({ id, themeId, roles });
  return {
    generationId: id,
    snapshotDigest: digest,
    profile: {
      id: `prof_${id}`,
      projectId: 'proj_p05a_test',
      productId: `prd_${id}`,
      version: 1,
      facts: {
        brand: 'Luma Derm',
        name: 'Ceramide Drops',
        category: 'Skincare',
        productType: 'dropper bottle',
        summary: 'Luma Derm Ceramide Drops daily serum.',
        benefits: ['hydration'],
        usps: ['gentle'],
        ingredients: [],
        claims: [],
        useCases: ['daily routine'],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'baseline',
        modelVersion: 'p05a-test',
        promptVersion: 'v1',
        configurationVersion: 'v1',
        inputDigest: digest,
        simulated: true,
        createdAt: '2026-12-18T00:00:00Z',
      },
      status: 'approved',
      confirmedAt: '2026-12-18T00:00:00Z',
    },
    visualProfileId: `vp_${id}`,
    visualFacts: [],
    approvedFacts: [],
    settings,
  };
}

function baseCandidate(overrides: Partial<CandidateProductInput> = {}): CandidateProductInput {
  return {
    benchmarkProductId: 'P01_TEST',
    productIdentity: 'Luma Derm Ceramide Drops',
    sku: 'SKU-NEW-101',
    brand: 'Luma Derm',
    productName: 'Ceramide Drops',
    category: 'Skincare',
    containerType: 'dropper bottle',
    provenanceKind: 'REAL_AUTHORIZED',
    sourceProvenance: 'Operator-authorized local folder',
    referenceMediaIds: ['m1'],
    sourceContentDigests: ['1'.repeat(64)],
    rightsOrAuthorizationStatus: 'OPERATOR_AUTHORIZED',
    selectionRationale: 'Held-out serum candidate',
    ...overrides,
  };
}

async function buildSinglePairBundle(opts: {
  restrictions?: string[];
  profile?: WorkerProfile;
  provenanceKind?: 'REAL_AUTHORIZED' | 'SYNTHETIC';
  rgb?: [number, number, number];
} = {}) {
  const profile = opts.profile ?? liveProfile;
  const prov = opts.provenanceKind ?? 'SYNTHETIC';
  const buf = await makePng(...(opts.rgb ?? [210, 225, 235]));
  const prep = await prepareReferenceDerivativeFromBuffer({
    mediaId: 'm1',
    inputOrder: 0,
    bytes: buf,
    provenanceKind: prov,
    visuallyReviewed: true,
    userConfirmedIdentity: 'MATCH',
    explicitRoles: ['FRONT'],
    profile,
  });
  const selection = auditProductIndependence(
    baseCandidate({
      provenanceKind: prov,
      rightsOrAuthorizationStatus: prov === 'REAL_AUTHORIZED' ? 'OPERATOR_AUTHORIZED' : 'SYNTHETIC_FIXTURE_ONLY',
      sourceContentDigests: [prep.derivative.sourceSha256],
    }),
    prov === 'REAL_AUTHORIZED' ? sampleInventory : undefined,
  );
  const prodInput: BenchmarkProductExperimentInput = {
    selection,
    context: makeCtx('gen_pair', 'clinical-science', ['hero']),
    mediaInputs: [prep.mediaInput],
    primaryMediaId: 'm1',
    userIntent: opts.restrictions ? { explicitRestrictions: opts.restrictions } : undefined,
    baseSeed: 4201,
    themeSelectionRationale: 'Clinical Science test pair',
  };
  const bundle = buildControlledExperimentBundle({ profile, products: [prodInput] });
  const refMap = new Map<string, Buffer>([[prep.derivative.derivativeSha256, prep.derivative.derivativeBuffer]]);
  return { bundle, prep, refMap };
}

// ============================================================================
// Product Independence (DG-P05A-DATA-01..05)
// ============================================================================

test('DG-P05A-DATA-01: Known training overlap is detected via SKU or SHA-256', () => {
  const byHash = auditProductIndependence(baseCandidate({ sourceContentDigests: ['a'.repeat(64)] }), sampleInventory);
  assert.equal(byHash.trainingOverlapStatus, 'KNOWN_OVERLAP');
  assert.equal(byHash.heldOutStatus, 'KNOWN_OVERLAP');
  assert.equal(byHash.eligibleForRealBenchmark, false);
});

test('DG-P05A-DATA-02: Reserved Human Gold products are excluded using authorized exclusion metadata', () => {
  const gold = auditProductIndependence(
    baseCandidate({ productIdentity: 'GoldBrand Barrier Cream', sku: 'SKU-GOLD-001', brand: 'GoldBrand', productName: 'Barrier Cream' }),
    sampleInventory,
  );
  assert.equal(gold.humanGoldOverlapStatus, 'KNOWN_OVERLAP');
  assert.equal(gold.heldOutStatus, 'KNOWN_OVERLAP');
  assert.equal(gold.eligibleForRealBenchmark, false);
});

test('DG-P05A-DATA-03: Missing exclusion inventory cannot produce verified independence', () => {
  const res = auditProductIndependence(baseCandidate(), undefined);
  assert.equal(res.heldOutStatus, 'UNVERIFIED_INDEPENDENCE');
  assert.equal(res.trainingOverlapStatus, 'UNVERIFIED');
  assert.equal(res.humanGoldOverlapStatus, 'UNVERIFIED');
  assert.equal(res.eligibleForRealBenchmark, false);
});

test('DG-P05A-DATA-04: Synthetic references cannot be classified as real held-out products', () => {
  const synth = auditProductIndependence(
    baseCandidate({ provenanceKind: 'SYNTHETIC', rightsOrAuthorizationStatus: 'SYNTHETIC_FIXTURE_ONLY' }),
    sampleInventory,
  );
  assert.equal(synth.eligibleForRealBenchmark, false);
  assert.notEqual(synth.heldOutStatus, 'VERIFIED_DISJOINT');
});

test('DG-P05A-DATA-05: Product-level overlap is not hidden by different image hashes', () => {
  const newPhotoOfTrainingProduct = auditProductIndependence(
    baseCandidate({
      productIdentity: 'BrandX Glow Serum',
      brand: 'BrandX',
      productName: 'Glow Serum',
      sourceContentDigests: ['9'.repeat(64)],
    }),
    sampleInventory,
  );
  assert.equal(newPhotoOfTrainingProduct.trainingOverlapStatus, 'KNOWN_OVERLAP');
  assert.equal(newPhotoOfTrainingProduct.heldOutStatus, 'KNOWN_OVERLAP');
  assert.equal(newPhotoOfTrainingProduct.eligibleForRealBenchmark, false);
});

// ============================================================================
// Reference Preparation (DG-P05A-REF-01..06)
// ============================================================================

test('DG-P05A-REF-01: Reference bytes match recorded source and derivative SHA-256 digests', async () => {
  const raw = await makePng(120, 140, 160);
  const { derivative } = await prepareReferenceDerivativeFromBuffer({
    mediaId: 'm_ref01',
    inputOrder: 0,
    bytes: raw,
    provenanceKind: 'SYNTHETIC',
    visuallyReviewed: true,
    userConfirmedIdentity: 'MATCH',
    explicitRoles: ['FRONT'],
    profile: liveProfile,
  });
  assert.equal(derivative.sourceSha256, createHash('sha256').update(raw).digest('hex'));
  assert.equal(derivative.derivativeSha256, createHash('sha256').update(derivative.derivativeBuffer).digest('hex'));
  assert.equal(derivative.derivativeBytes, derivative.derivativeBuffer.byteLength);
});

test('DG-P05A-REF-02: Corrupted or unreadable input is rejected cleanly', async () => {
  await assert.rejects(
    () => prepareReferenceDerivativeFromBuffer({
      mediaId: 'm_corrupt',
      inputOrder: 0,
      bytes: Buffer.from('not-a-valid-image-payload'),
      provenanceKind: 'SYNTHETIC',
      profile: liveProfile,
    }),
    /DESIGN_REFERENCE_INVALID/,
  );
  await assert.rejects(
    () => prepareReferenceDerivativeFromReader(
      '/nonexistent/path/missing.png',
      async () => { throw new Error('ENOENT'); },
      {
        mediaId: 'm_missing',
        inputOrder: 0,
        provenanceKind: 'SYNTHETIC',
        profile: liveProfile,
      },
    ),
    /DESIGN_REFERENCE_INVALID/,
  );
});

test('DG-P05A-REF-03: Identical derivatives are reused across Condition A and Condition B', async () => {
  const { bundle } = await buildSinglePairBundle();
  const a = bundle.entries.find(e => e.conditionId === 'CONDITION_A_V1')!;
  const b = bundle.entries.find(e => e.conditionId === 'CONDITION_B_V2_1')!;
  assert.deepEqual(a.referenceContentDigests, b.referenceContentDigests);
  assert.deepEqual(a.referenceBindings, b.referenceBindings);
});

test('DG-P05A-REF-04: Ten selected images remain fully accounted for through P02 coverage ledger', async () => {
  const inputs = [];
  for (let i = 0; i < 10; i += 1) {
    const buf = await makePng(50 + i * 15, 100 + i * 10, 150 + i * 5);
    const prep = await prepareReferenceDerivativeFromBuffer({
      mediaId: `m_${i}`,
      inputOrder: i,
      bytes: buf,
      provenanceKind: 'SYNTHETIC',
      visuallyReviewed: true,
      userConfirmedIdentity: 'MATCH',
      explicitRoles: i === 0 ? ['FRONT'] : i === 8 ? ['PACKAGING'] : i === 9 ? ['TEXTURE'] : ['ALTERNATE'],
      profile: liveProfile,
    });
    inputs.push(prep.mediaInput);
  }
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-10-refs',
    textual: { brand: 'Luma', name: 'Serum', category: 'Skincare', themeId: 'clinical-science', requestedRoles: ['hero', 'packaging', 'texture'] },
    mediaInputs: inputs,
    primaryMediaId: 'm_0',
    profile: liveProfile,
  });
  assert.equal(pool.coverageLedger.entries.length, 10);
});

test('DG-P05A-REF-05: Direct reference bindings respect Worker maxReferences capacity', async () => {
  const inputs = [];
  for (let i = 0; i < 5; i += 1) {
    const buf = await makePng(60 + i * 20, 80 + i * 15, 110 + i * 10);
    const prep = await prepareReferenceDerivativeFromBuffer({
      mediaId: `m_cap_${i}`,
      inputOrder: i,
      bytes: buf,
      provenanceKind: 'SYNTHETIC',
      visuallyReviewed: true,
      userConfirmedIdentity: 'MATCH',
      explicitRoles: i === 0 ? ['FRONT'] : ['ALTERNATE'],
      profile: liveProfile,
    });
    inputs.push(prep.mediaInput);
  }
  const selection = auditProductIndependence(baseCandidate({ provenanceKind: 'SYNTHETIC', rightsOrAuthorizationStatus: 'SYNTHETIC_FIXTURE_ONLY' }));
  const bundle = buildControlledExperimentBundle({
    profile: liveProfile,
    products: [{
      selection,
      context: makeCtx('gen_cap', 'clinical-science', ['hero', 'artistic']),
      mediaInputs: inputs,
      primaryMediaId: 'm_cap_0',
      baseSeed: 4201,
      themeSelectionRationale: 'Capacity test',
    }],
  });
  assert.equal(bundle.entries.every(e => e.referenceBindings.length <= liveProfile.maxReferences), true);
});

test('DG-P05A-REF-06: Unresolved semantic evidence is not fabricated by technical image decoding', async () => {
  const raw = await makePng(200, 180, 170);
  const { derivative, mediaInput } = await prepareReferenceDerivativeFromBuffer({
    mediaId: 'm_unreviewed',
    inputOrder: 0,
    bytes: raw,
    provenanceKind: 'SYNTHETIC',
    visuallyReviewed: false,
    userConfirmedIdentity: 'MATCH',
    explicitRoles: ['PACKAGING'],
    profile: liveProfile,
  });
  assert.equal(derivative.identityStatus, 'UNRESOLVED');
  assert.equal(derivative.explicitRoles.length, 0);
  assert.equal(mediaInput.userConfirmedIdentity, 'UNKNOWN');
  assert.equal(mediaInput.explicitRoles, undefined);
});

// ============================================================================
// Experiment Integrity (DG-P05A-PAIR-01..10)
// ============================================================================

async function getValidPairConditions(): Promise<{ a: ConditionOutcomeForPair; b: ConditionOutcomeForPair }> {
  const { bundle } = await buildSinglePairBundle();
  const ea = bundle.entries.find(e => e.conditionId === 'CONDITION_A_V1')!;
  const eb = bundle.entries.find(e => e.conditionId === 'CONDITION_B_V2_1')!;
  const toCond = (e: typeof ea): ConditionOutcomeForPair => ({
    conditionId: e.conditionId,
    status: 'COMPILED',
    compilerVersion: e.compilerVersion,
    compilerImplementationFingerprint: e.compilerImplementationFingerprint,
    compilerSourceDigest: e.compilerSourceDigest,
    campaignPlanDigest: e.campaignPlanDigest,
    assetSpecDigest: e.assetSpecDigest,
    inputEvidenceDigest: e.inputEvidenceDigest,
    spec: e.generationSpec!,
    workerRequestPreview: e.workerRequestPreview!,
    referenceBindings: e.referenceBindings,
    referenceOrder: e.referenceOrder,
    referenceContentDigests: e.referenceContentDigests,
    representationLimitations: [],
  });
  return { a: toCond(ea), b: toCond(eb) };
}

test('DG-P05A-PAIR-01: Valid compiler-only pair passes integrity validation', async () => {
  const { a, b } = await getValidPairConditions();
  const res = validateCompilerPairIntegrity({ pairId: 'P01', conditionA: a, conditionB: b });
  assert.equal(res.valid, true);
  assert.equal(res.status, 'MATCHED_EXECUTABLE_PAIR');
  assert.equal(res.mismatches.length, 0);
});

test('DG-P05A-PAIR-02: Different seed across conditions is detected and rejected', async () => {
  const { a, b } = await getValidPairConditions();
  const badB: ConditionOutcomeForPair = {
    ...b,
    workerRequestPreview: { ...b.workerRequestPreview!, inference: { ...b.workerRequestPreview!.inference, seed: 9999 } },
  };
  const res = validateCompilerPairIntegrity({ pairId: 'P02', conditionA: a, conditionB: badB });
  assert.equal(res.valid, false);
  assert.equal(res.mismatches.includes('SEED_MISMATCH'), true);
});

test('DG-P05A-PAIR-03: Different reference bytes across conditions are detected', async () => {
  const { a, b } = await getValidPairConditions();
  const badB: ConditionOutcomeForPair = {
    ...b,
    workerRequestPreview: {
      ...b.workerRequestPreview!,
      references: [{ ...b.workerRequestPreview!.references[0], sha256: 'f'.repeat(64) }],
    },
  };
  const res = validateCompilerPairIntegrity({ pairId: 'P03', conditionA: a, conditionB: badB });
  assert.equal(res.valid, false);
  assert.equal(res.mismatches.some(m => m.startsWith('REFERENCE_BYTES_OR_ORDER_MISMATCH')), true);
});

test('DG-P05A-PAIR-04: Different reference order across conditions is detected', async () => {
  const { a, b } = await getValidPairConditions();
  const badB: ConditionOutcomeForPair = { ...b, referenceOrder: ['images.image0:other:ALTERNATE'] };
  const res = validateCompilerPairIntegrity({ pairId: 'P04', conditionA: a, conditionB: badB });
  assert.equal(res.valid, false);
  assert.equal(res.mismatches.includes('REFERENCE_ORDER_METADATA_MISMATCH'), true);
});

test('DG-P05A-PAIR-05: Different sampling configuration across conditions is detected', async () => {
  const { a, b } = await getValidPairConditions();
  const badB: ConditionOutcomeForPair = {
    ...b,
    workerRequestPreview: { ...b.workerRequestPreview!, inference: { ...b.workerRequestPreview!.inference, steps: 20 } },
  };
  const res = validateCompilerPairIntegrity({ pairId: 'P05', conditionA: a, conditionB: badB });
  assert.equal(res.valid, false);
  assert.equal(res.mismatches.includes('SAMPLING_MISMATCH'), true);
});

test('DG-P05A-PAIR-06: Different model or workflow digest across conditions is detected', async () => {
  const { a, b } = await getValidPairConditions();
  const badB: ConditionOutcomeForPair = {
    ...b,
    workerRequestPreview: { ...b.workerRequestPreview!, modelDigest: '0'.repeat(64) },
  };
  const res = validateCompilerPairIntegrity({ pairId: 'P06', conditionA: a, conditionB: badB });
  assert.equal(res.valid, false);
  assert.equal(res.mismatches.includes('MODEL_DIGEST_MISMATCH'), true);
});

test('DG-P05A-PAIR-07: Different final AssetSpec across conditions is detected', async () => {
  const { a, b } = await getValidPairConditions();
  const badB: ConditionOutcomeForPair = { ...b, assetSpecDigest: '2'.repeat(64) };
  const res = validateCompilerPairIntegrity({ pairId: 'P07', conditionA: a, conditionB: badB });
  assert.equal(res.valid, false);
  assert.equal(res.mismatches.includes('ASSET_SPEC_DIGEST_MISMATCH'), true);
});

test('DG-P05A-PAIR-08: Expected compiler-dependent prompt and digest differences are allowed', async () => {
  const { a, b } = await getValidPairConditions();
  assert.notEqual(a.workerRequestPreview!.prompt, b.workerRequestPreview!.prompt);
  assert.notEqual(a.workerRequestPreview!.requestDigest, b.workerRequestPreview!.requestDigest);
  const res = validateCompilerPairIntegrity({ pairId: 'P08', conditionA: a, conditionB: b });
  assert.equal(res.valid, true);
  assert.equal(res.allowedDifferences.includes('prompt_text_differs_by_compiler'), true);
  assert.equal(res.allowedDifferences.includes('request_digest_differs_by_prompt'), true);
});

test('DG-P05A-PAIR-09: Baseline representational limitations remain explicitly visible', async () => {
  const { bundle } = await buildSinglePairBundle({ restrictions: ['no water droplets'] });
  assert.equal(bundle.pairReports[0].status, 'BASELINE_REPRESENTATION_LIMITATION');
  assert.equal(bundle.pairReports[0].representationLimitations.some(l => l.includes('explicitRestrictions')), true);
});

test('DG-P05A-PAIR-10: Compilation rejection is recorded explicitly and not silently excluded', async () => {
  // Tight 1250 B limit causes frozen v1 to reject (DESIGN_PROMPT_LIMIT) while v2.1 compiles via anchored compression
  const { bundle } = await buildSinglePairBundle({ profile: { ...liveProfile, maxPromptBytes: 1250 } });
  const a = bundle.entries.find(e => e.conditionId === 'CONDITION_A_V1')!;
  const b = bundle.entries.find(e => e.conditionId === 'CONDITION_B_V2_1')!;
  assert.equal(a.executionStatus, 'CONDITION_REJECTED');
  assert.equal(b.executionStatus, 'READY_OFFLINE_NOT_EXECUTED');
  assert.equal(bundle.pairReports[0].status, 'CONDITION_REJECTED');
});

// ============================================================================
// Provenance (DG-P05A-PRV-01..05)
// ============================================================================

test('DG-P05A-PRV-01: Identical inputs produce deterministic manifest digests', async () => {
  const first = await buildSinglePairBundle();
  const second = await buildSinglePairBundle();
  assert.equal(first.bundle.manifestDigest, second.bundle.manifestDigest);
});

test('DG-P05A-PRV-02: Changed reference bytes invalidate the manifest digest', async () => {
  const first = await buildSinglePairBundle({ rgb: [100, 100, 100] });
  const second = await buildSinglePairBundle({ rgb: [200, 150, 120] });
  assert.notEqual(first.bundle.manifestDigest, second.bundle.manifestDigest);
});

test('DG-P05A-PRV-03: Compiler implementation provenance distinguishes v1 and v2.1 via version, fingerprint, and source digest', async () => {
  const { bundle } = await buildSinglePairBundle();
  const a = bundle.entries.find(e => e.conditionId === 'CONDITION_A_V1')!;
  const b = bundle.entries.find(e => e.conditionId === 'CONDITION_B_V2_1')!;
  assert.notEqual(a.compilerVersion, b.compilerVersion);
  assert.notEqual(a.compilerImplementationFingerprint, b.compilerImplementationFingerprint);
  assert.notEqual(a.compilerSourceDigest, b.compilerSourceDigest);
});

test('DG-P05A-PRV-04: Working-tree source file changes are captured by compilerSourceDigest', () => {
  const baseContents: Record<string, string> = {};
  for (const rel of [...V1_SOURCE_FILES, ...V21_SOURCE_FILES]) {
    baseContents[rel] = `// baseline content for ${rel}\n`;
  }
  const before = computeCompilerSourceProvenance({ sourceContents: baseContents });
  assert.equal(Object.keys(before.unitDigests).length, 10);
  assert.equal(before.provenanceCaptureMode, 'FILE_BYTES');
  assert.equal(before.v1FingerprintIsConstantPolicyDigest, true);
  assert.equal(before.v21FingerprintIsConstantPolicyDigest, true);

  // Mutate one Compiler v2.1 working-tree file and verify source digest updates while v1 stays unchanged
  const mutatedContents = {
    ...baseContents,
    'ai/src/design-generation/compiler.ts': `${baseContents['ai/src/design-generation/compiler.ts']}// uncommitted working-tree edit\n`,
  };
  const after = computeCompilerSourceProvenance({ sourceContents: mutatedContents });
  assert.notEqual(before.v21SourceDigest, after.v21SourceDigest);
  assert.equal(before.v1SourceDigest, after.v1SourceDigest);

  // In-process live unit capture also produces 10 distinct SHA-256 digests with zero node:fs usage
  const liveInProcess = computeCompilerSourceProvenance();
  assert.equal(liveInProcess.provenanceCaptureMode, 'IN_PROCESS_COMPILED_FUNCTIONS');
  assert.equal(Object.keys(liveInProcess.unitDigests).length, 10);
});

test('DG-P05A-PRV-05: Shareable experiment manifest artifacts exclude secrets and credentials', async () => {
  const { bundle } = await buildSinglePairBundle();
  const serialized = JSON.stringify(bundle);
  assert.equal(/Bearer\s+[A-Za-z0-9._-]{8,}|sk-[A-Za-z0-9_-]{8,}|RECUT_DESIGN_WORKER_TOKEN/i.test(serialized), false);
});

// ============================================================================
// Evaluation Protocol (DG-P05A-EVAL-01..05)
// ============================================================================

test('DG-P05A-EVAL-01: Blind reviewer artifacts do not expose compiler condition, version, or prompt length', async () => {
  const { bundle } = await buildSinglePairBundle();
  const pkg = buildBlindEvaluationPackage(bundle.entries, 20261218);
  const reviewerJson = JSON.stringify(pkg.reviewerItems);
  assert.equal(/CONDITION_A_V1|CONDITION_B_V2_1|design-image-compiler\.v1|design-image-compiler\.v2\.1|promptBytes/i.test(reviewerJson), false);
  assert.equal(pkg.reviewerItems.length, 2);
});

test('DG-P05A-EVAL-02: Blind condition mapping remains cleanly reversible after review', async () => {
  const { bundle } = await buildSinglePairBundle();
  const pkg = buildBlindEvaluationPackage(bundle.entries, 20261218);
  assert.equal(pkg.blindMapping.length, 2);
  const mappedConditions = new Set(pkg.blindMapping.map(m => m.conditionId));
  assert.deepEqual(mappedConditions, new Set(['CONDITION_A_V1', 'CONDITION_B_V2_1']));
});

test('DG-P05A-EVAL-03: Critical failures are tracked separately and cannot be hidden by high aesthetic scores', async () => {
  const { bundle } = await buildSinglePairBundle();
  const pkg = buildBlindEvaluationPackage(bundle.entries, 20261218);
  const itemA = pkg.blindMapping.find(m => m.conditionId === 'CONDITION_A_V1')!;
  const itemB = pkg.blindMapping.find(m => m.conditionId === 'CONDITION_B_V2_1')!;
  const summary = summarizeBlindReviewResults([
    { reviewItemId: itemA.reviewItemId, scores: { aesthetic_quality: 5, product_identity_fidelity: 5 }, criticalFailures: [] },
    { reviewItemId: itemB.reviewItemId, scores: { aesthetic_quality: 5, product_identity_fidelity: 1 }, criticalFailures: ['CRITICAL_WRONG_PRODUCT_IDENTITY'] },
  ], pkg.blindMapping);
  assert.equal(summary.criticalFailuresB, 1);
  assert.equal(summary.criticalFailuresA, 0);
  assert.equal(pkg.proposedAcceptancePolicy.noWeightedOverallScore, true);
});

test('DG-P05A-EVAL-04: Missing or rejected outputs remain explicitly represented in reviewer items and summaries', async () => {
  const { bundle } = await buildSinglePairBundle({ profile: { ...liveProfile, maxPromptBytes: 1250 } });
  const pkg = buildBlindEvaluationPackage(bundle.entries, 20261218);
  assert.equal(pkg.reviewerItems.some(i => i.outputAvailability === 'MISSING_CONDITION_REJECTED'), true);
  const itemA = pkg.blindMapping.find(m => m.conditionId === 'CONDITION_A_V1')!;
  const summary = summarizeBlindReviewResults(
    [{ reviewItemId: itemA.reviewItemId, scores: {}, criticalFailures: [], outputMissing: true }],
    pkg.blindMapping,
  );
  assert.equal(summary.missingOutputsA, 1);
});

test('DG-P05A-EVAL-05: Campaign-level and image-level metrics remain explicitly separate', async () => {
  const { bundle } = await buildSinglePairBundle();
  const pkg = buildBlindEvaluationPackage(bundle.entries, 20261218);
  const imageIds = new Set(pkg.imageLevelRubric.map(m => m.metricId));
  assert.equal(pkg.campaignLevelMetrics.every(m => !imageIds.has(m)), true);
  assert.equal(pkg.campaignLevelMetrics.includes('composition_diversity'), true);
  assert.equal(imageIds.has('product_identity_fidelity'), true);
});

// ============================================================================
// Execution Safety (DG-P05A-EXEC-01..07)
// ============================================================================

test('DG-P05A-EXEC-01: Offline dry-run performs zero remote network calls', async () => {
  const { bundle, refMap } = await buildSinglePairBundle();
  const origFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('Network call forbidden in offline dry-run');
  }) as typeof fetch;
  try {
    const report = runOfflineExecutionDryRun({ bundle, profile: liveProfile, referenceBuffersBySha256: refMap });
    assert.equal(report.dryRunPassed, true);
    assert.equal(report.networkCallsPerformed, 0);
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('DG-P05A-EXEC-02: Invalid Worker capability limits reject preparation during dry-run', async () => {
  const { bundle, refMap } = await buildSinglePairBundle();
  const mismatchedProfile: WorkerProfile = { ...liveProfile, modelDigest: '0'.repeat(64) };
  assert.throws(
    () => runOfflineExecutionDryRun({ bundle, profile: mismatchedProfile, referenceBuffersBySha256: refMap }),
    /DESIGN_WORKER_PROFILE_MISMATCH/,
  );
});

test('DG-P05A-EXEC-03: Live execution is disabled by default and rejects unauthorized live requests', async () => {
  const { bundle, refMap } = await buildSinglePairBundle();
  const offline = runOfflineExecutionDryRun({ bundle, profile: liveProfile, referenceBuffersBySha256: refMap });
  assert.equal(offline.liveExecutionEnabled, false);
  assert.throws(
    () => runOfflineExecutionDryRun({ bundle, profile: liveProfile, referenceBuffersBySha256: refMap, liveExecutionRequested: true }),
    /DESIGN_LIVE_EXECUTION_UNAUTHORIZED/,
  );
});

test('DG-P05A-EXEC-04: Unknown remote outcome or epoch mismatch never triggers automatic resubmission', async () => {
  const { bundle } = await buildSinglePairBundle();
  const req = bundle.entries[0].workerRequestPreview!;
  const unknownRec: PersistedAttemptRecord = {
    experimentId: bundle.experimentId,
    pairId: bundle.entries[0].pairId,
    conditionId: 'CONDITION_A_V1',
    attemptId: req.attemptId,
    workerEpoch: req.expectedWorkerEpoch,
    requestBodyJson: JSON.stringify(req),
    requestDigest: req.requestDigest,
    lastPhase: 'SUBMITTED_UNKNOWN',
  };
  const d1 = planRecoveryAction(unknownRec, req.expectedWorkerEpoch);
  assert.equal(d1.action, 'RECONCILE_UNRESOLVED_OUTCOME');
  assert.equal(d1.allowResubmit, false);

  const d2 = planRecoveryAction({ ...unknownRec, lastPhase: 'QUEUED' }, 'different_epoch_after_restart');
  assert.equal(d2.action, 'RECONCILE_UNRESOLVED_OUTCOME');
  assert.equal(d2.allowResubmit, false);
});

test('DG-P05A-EXEC-05: Persisted immutable request replays verbatim without silent recompilation', async () => {
  const { bundle } = await buildSinglePairBundle();
  const reqA = bundle.entries[0].workerRequestPreview!;
  const body = JSON.stringify(reqA);
  const rec: PersistedAttemptRecord = {
    experimentId: bundle.experimentId,
    pairId: bundle.entries[0].pairId,
    conditionId: 'CONDITION_A_V1',
    attemptId: reqA.attemptId,
    workerEpoch: reqA.expectedWorkerEpoch,
    requestBodyJson: body,
    requestDigest: reqA.requestDigest,
    lastPhase: 'NOT_SUBMITTED',
  };
  const decision = planRecoveryAction(rec, reqA.expectedWorkerEpoch);
  assert.equal(decision.action, 'REPLAY_IMMUTABLE_REQUEST');
  assert.equal(decision.recompiled, false);
  assert.equal(decision.requestBodyJson, body);
});

test('DG-P05A-EXEC-06: Counterbalanced execution ordering is reproducible for identical seed', async () => {
  const { bundle } = await buildSinglePairBundle();
  const plan1 = buildCounterbalancedExecutionPlan(bundle.entries, 20261218);
  const plan2 = buildCounterbalancedExecutionPlan(bundle.entries, 20261218);
  assert.deepEqual(plan1, plan2);
});

test('DG-P05A-EXEC-07: Missing real references prevent real-benchmark readiness even when synthetic dry-run succeeds', async () => {
  const { bundle, refMap } = await buildSinglePairBundle({ provenanceKind: 'SYNTHETIC' });
  const report = runOfflineExecutionDryRun({ bundle, profile: liveProfile, referenceBuffersBySha256: refMap });
  assert.equal(report.dryRunPassed, true);
  assert.equal(bundle.provenanceKind, 'SYNTHETIC_DEMO_ONLY');
  assert.equal(report.realBenchmarkReady, false);
  assert.equal(report.blockers.some(b => b.includes('Gate G2 BLOCKED')), true);
});
