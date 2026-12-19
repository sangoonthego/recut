import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import fluxProfileDoc from '../design-worker/flux3-int8-convrot-profile.json';
import type { CreativeContext } from '../src/design-generation/baseline-planner';
import { designDigest, validateDesign, type WorkerProfile } from '../src/design-generation/contract';
import { buildValidatedEvidencePool } from '../src/design-generation/evidence/evidence-pool';
import {
  planRecoveryAction,
  runOfflineExecutionDryRun,
} from './design-generation-p05/execution-preflight';
import {
  buildControlledExperimentBundle,
  buildExperimentFreezeManifest,
  computeCompilerSourceProvenance,
  V1_SOURCE_FILES,
  V21_SOURCE_FILES,
  type BenchmarkProductExperimentInput,
} from './design-generation-p05/experiment-builder';
import {
  auditProductIndependence,
  type AuthorizedExclusionInventory,
  type CandidateProductInput,
} from './design-generation-p05/product-selection';
import {
  prepareReferenceDerivativeFromBuffer,
} from './design-generation-p05/reference-preparation';

const LIVE_PROFILE = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');

function makeInventory(overrides: Partial<AuthorizedExclusionInventory> = {}): AuthorizedExclusionInventory {
  return {
    inventoryVersion: 'recut-d2-exclusion-inventory.test.v1',
    coverageStatus: 'COMPLETE_FOR_DECLARED_SCOPE',
    knownCoverageGaps: [],
    developmentProductIdentities: ['dev brand unapproved serum', 'acme skin radiance drops'],
    developmentSkus: ['sku-dev-unapproved-01', 'sku-acme-01'],
    developmentBrands: ['Dev Brand', 'Acme Skin'],
    trainingProductIdentities: ['cosrx snail mucin'],
    trainingSkus: ['sku-cosrx-01'],
    trainingSourceSha256s: ['1111111111111111111111111111111111111111111111111111111111111111'],
    trainingTargetSha256s: ['2222222222222222222222222222222222222222222222222222222222222222'],
    trainingNearDuplicateDigests: ['3333333333333333333333333333333333333333333333333333333333333333'],
    humanGoldProductIdentities: ['gold reserved cleanser'],
    humanGoldSkus: ['sku-gold-01'],
    humanGoldSourceSha256s: ['4444444444444444444444444444444444444444444444444444444444444444'],
    reservedEvaluationProductIds: ['sku-eval-val-01'],
    reservedEvaluationImageSha256: ['5555555555555555555555555555555555555555555555555555555555555555'],
    historicalTuningProductIdentities: ['Good Molecules Discoloration Correcting Serum'],
    historicalTuningBrands: ['Good Molecules'],
    historicalTuningImageSha256: ['6666666666666666666666666666666666666666666666666666666666666666'],
    ...overrides,
  };
}

function makeCandidate(overrides: Partial<CandidateProductInput> = {}): CandidateProductInput {
  return {
    benchmarkProductId: 'P01_TEST',
    productIdentity: 'Lumen Pure Barrier Drops 30mL',
    sku: 'ean-9990001112223',
    brand: 'Lumen Pure',
    productName: 'Barrier Drops',
    category: 'Skincare',
    containerType: 'glass dropper bottle',
    provenanceKind: 'REAL_AUTHORIZED',
    sourceProvenance: 'Open Beauty Facts CC BY-SA 3.0',
    referenceMediaIds: ['ref_front'],
    sourceContentDigests: ['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'],
    rightsOrAuthorizationStatus: 'EXPLICIT_LICENSE_AUTHORIZED',
    licenseEvidence: 'CC BY-SA 3.0 per https://world.openbeautyfacts.org/terms-of-use',
    operatorIdentityConfirmed: true,
    selectionRationale: 'Independent test product',
    ...overrides,
  };
}

async function makeValidJpeg(width: number, height: number, orientation?: number): Promise<Buffer> {
  const base = sharp({
    create: { width, height, channels: 3, background: { r: 195, g: 210, b: 225 } },
  });
  const pipeline = orientation ? base.withMetadata({ orientation }) : base;
  return pipeline.jpeg({ quality: 90 }).toBuffer();
}

function makeContext(
  id: string,
  brand: string,
  name: string,
  containerType: string,
  themeId: CreativeContext['settings']['themeId'],
): CreativeContext {
  const settings: CreativeContext['settings'] = {
    themeId,
    requestedRoles: ['hero', 'lifestyle', 'artistic'],
    includeContent: false,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
  };
  const digest = designDigest({ id, brand, name, settings });
  return {
    generationId: `gen_${id}`,
    snapshotDigest: digest,
    profile: {
      id: `prof_${id}`,
      projectId: 'proj_g2_test',
      productId: `prd_${id}`,
      version: 1,
      facts: {
        brand,
        name,
        category: 'Skincare',
        productType: containerType,
        summary: `${brand} ${name}`,
        benefits: [],
        usps: [],
        ingredients: [],
        claims: [],
        useCases: ['daily routine'],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'operator-benchmark-manifest',
        modelVersion: 'g2-test',
        promptVersion: 'v1',
        configurationVersion: 'v1',
        inputDigest: digest,
        simulated: false,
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

async function makeRealThreeProductInputs(operatorConfirmed: boolean): Promise<{
  readonly products: BenchmarkProductExperimentInput[];
  readonly buffersBySha: Map<string, Buffer>;
}> {
  const inv = makeInventory();
  const defs = [
    {
      id: 'P01_SERUM',
      brand: 'The Ordinary',
      name: 'Hyaluronic Acid 2% + B5',
      containerType: 'frosted glass dropper bottle',
      themeId: 'clinical-science' as const,
      baseSeed: 20261201,
      restrictions: ['no water droplets'] as const,
    },
    {
      id: 'P02_SUNSCREEN',
      brand: 'La Roche-Posay',
      name: 'Anthelios UVMune 400 SPF 50+',
      containerType: 'squeeze tube',
      themeId: 'optical-art' as const,
      baseSeed: 20261211,
    },
    {
      id: 'P03_MOISTURIZER',
      brand: 'NIVEA',
      name: 'Creme 150 mL',
      containerType: 'round metal cream tin',
      themeId: 'sculptural-luxury' as const,
      baseSeed: 20261221,
    },
  ];

  const buffersBySha = new Map<string, Buffer>();
  const products: BenchmarkProductExperimentInput[] = [];
  for (let i = 0; i < defs.length; i += 1) {
    const d = defs[i];
    const buf = await makeValidJpeg(900 + i * 20, 1200 + i * 20);
    const prep = await prepareReferenceDerivativeFromBuffer({
      bytes: buf,
      mediaId: `${d.id.toLowerCase()}_front`,
      inputOrder: 0,
      provenanceKind: 'REAL_AUTHORIZED',
      visuallyReviewed: true,
      userConfirmedIdentity: 'MATCH',
      explicitRoles: ['FRONT'],
      quality: 'USABLE',
      profile: LIVE_PROFILE,
    });
    buffersBySha.set(prep.derivative.derivativeSha256, prep.derivative.derivativeBuffer);
    const selection = auditProductIndependence(
      makeCandidate({
        benchmarkProductId: d.id,
        productIdentity: `${d.brand} ${d.name}`,
        sku: `ean-g2-test-${i + 1}`,
        brand: d.brand,
        productName: d.name,
        containerType: d.containerType,
        referenceMediaIds: [prep.derivative.mediaId],
        sourceContentDigests: [prep.derivative.sourceSha256],
        operatorIdentityConfirmed: operatorConfirmed,
      }),
      inv,
    );
    products.push({
      selection,
      context: makeContext(d.id, d.brand, d.name, d.containerType, d.themeId),
      mediaInputs: [prep.mediaInput],
      primaryMediaId: prep.derivative.mediaId,
      ...(d.restrictions ? { userIntent: { explicitRestrictions: [...d.restrictions] } } : {}),
      baseSeed: d.baseSeed,
      themeSelectionRationale: `${d.themeId} rationale`,
    });
  }
  return { products, buffersBySha };
}

test('DG-G2-INV-02: excludes development corpus products regardless of training_approved flag', () => {
  const res = auditProductIndependence(
    makeCandidate({
      brand: 'Dev Brand',
      productName: 'Unapproved Serum',
      productIdentity: 'Dev Brand Unapproved Serum',
      sku: 'sku-dev-unapproved-01',
    }),
    makeInventory(),
  );
  assert.equal(res.developmentOverlapStatus, 'KNOWN_OVERLAP');
  assert.equal(res.heldOutStatus, 'KNOWN_OVERLAP');
  assert.equal(res.eligibleForRealBenchmark, false);
});

test('DG-G2-INV-03: detects source, target, and near-duplicate digest overlap', () => {
  const inv = makeInventory();
  const srcHit = auditProductIndependence(
    makeCandidate({ sourceContentDigests: [inv.trainingSourceSha256s[0]] }),
    inv,
  );
  const tgtHit = auditProductIndependence(
    makeCandidate({ sourceContentDigests: [inv.trainingTargetSha256s[0]] }),
    inv,
  );
  const nearHit = auditProductIndependence(
    makeCandidate({ sourceContentDigests: [inv.trainingNearDuplicateDigests[0]] }),
    inv,
  );
  assert.equal(srcHit.trainingOverlapStatus, 'KNOWN_OVERLAP');
  assert.equal(tgtHit.trainingOverlapStatus, 'KNOWN_OVERLAP');
  assert.equal(nearHit.trainingOverlapStatus, 'POSSIBLE_OVERLAP');
  assert.equal(srcHit.eligibleForRealBenchmark, false);
  assert.equal(tgtHit.eligibleForRealBenchmark, false);
  assert.equal(nearHit.eligibleForRealBenchmark, false);
});

test('DG-G2-INV-04: excludes historical Good Molecules compiler tuning fixture by identity, brand, or digest', () => {
  const inv = makeInventory();
  const hit = auditProductIndependence(
    makeCandidate({
      brand: 'Good Molecules',
      productName: 'Discoloration Correcting Serum',
      productIdentity: 'Good Molecules Discoloration Correcting Serum',
    }),
    inv,
  );
  assert.equal(hit.historicalTuningOverlapStatus, 'KNOWN_OVERLAP');
  assert.equal(hit.heldOutStatus, 'KNOWN_OVERLAP');
  assert.equal(hit.eligibleForRealBenchmark, false);
});

test('DG-G2-INV-05: PARTIAL_COVERAGE and UNAVAILABLE inventory block real admission with explicit gaps', () => {
  const partial = auditProductIndependence(
    makeCandidate(),
    makeInventory({ coverageStatus: 'PARTIAL_COVERAGE', knownCoverageGaps: ['Remote Drive mirror not scanned'] }),
  );
  const unavail = auditProductIndependence(
    makeCandidate(),
    makeInventory({ coverageStatus: 'UNAVAILABLE' }),
  );
  assert.equal(partial.heldOutStatus, 'UNVERIFIED_INDEPENDENCE');
  assert.equal(partial.eligibleForRealBenchmark, false);
  assert.ok(partial.knownLimitations.some(l => l.includes('PARTIAL_COVERAGE')));
  assert.equal(unavail.heldOutStatus, 'UNVERIFIED_INDEPENDENCE');
  assert.equal(unavail.eligibleForRealBenchmark, false);
});

test('DG-G2-DATA-01: three disjoint authorized operator-confirmed products yield REAL_HELD_OUT bundle', async () => {
  const { products } = await makeRealThreeProductInputs(true);
  const bundle = buildControlledExperimentBundle({
    profile: LIVE_PROFILE,
    products,
    requireRealData: true,
  });
  assert.equal(bundle.provenanceKind, 'REAL_HELD_OUT');
  assert.equal(bundle.realBenchmarkReady, true);
  assert.equal(bundle.products.length, 3);
  assert.equal(bundle.entries.length, 18);
});

test('DG-G2-DATA-02: PUBLIC_ACCESSIBLE_UNVERIFIED is rejected from real benchmark admission', () => {
  const res = auditProductIndependence(
    makeCandidate({ rightsOrAuthorizationStatus: 'PUBLIC_ACCESSIBLE_UNVERIFIED' }),
    makeInventory(),
  );
  assert.equal(res.eligibleForRealBenchmark, false);
  assert.ok(res.knownLimitations.some(l => l.includes('PUBLIC_ACCESSIBLE_UNVERIFIED')));
});

test('DG-G2-DATA-03: distinguishes brand-level overlap from product-level overlap', () => {
  const inv = makeInventory();
  const sameBrandDiffSku = auditProductIndependence(
    makeCandidate({
      brand: 'Acme Skin',
      productName: 'Mineral Night Balm',
      productIdentity: 'Acme Skin Mineral Night Balm',
      sku: 'sku-acme-new-99',
    }),
    inv,
  );
  assert.equal(sameBrandDiffSku.brandLevelOverlapObserved, true);
  assert.equal(sameBrandDiffSku.developmentOverlapStatus, 'DISJOINT');
  assert.equal(sameBrandDiffSku.heldOutStatus, 'VERIFIED_DISJOINT');
  assert.equal(sameBrandDiffSku.eligibleForRealBenchmark, true);
});

test('DG-G2-DATA-04: flags ambiguous alias match as POSSIBLE_OVERLAP and blocks admission', () => {
  const inv = makeInventory();
  const alias = auditProductIndependence(
    makeCandidate({
      brand: 'Acme Skin',
      productName: 'Radiance Drops Deluxe Edition',
      productIdentity: 'Acme Radiance Drops Deluxe',
      sku: 'sku-acme-alias-99',
    }),
    inv,
  );
  assert.equal(alias.developmentOverlapStatus, 'POSSIBLE_OVERLAP');
  assert.equal(alias.heldOutStatus, 'POSSIBLE_OVERLAP');
  assert.equal(alias.eligibleForRealBenchmark, false);
});

test('DG-G2-DATA-05: EXPLICIT_LICENSE_AUTHORIZED without non-empty licenseEvidence blocks admission', () => {
  const res = auditProductIndependence(
    makeCandidate({ rightsOrAuthorizationStatus: 'EXPLICIT_LICENSE_AUTHORIZED', licenseEvidence: '   ' }),
    makeInventory(),
  );
  assert.equal(res.eligibleForRealBenchmark, false);
  assert.ok(res.knownLimitations.some(l => l.includes('licenseEvidence')));
});

test('DG-G2-DATA-06: operatorIdentityConfirmed=false blocks realBenchmarkReady and marks REAL_PENDING_OPERATOR_CONFIRMATION', async () => {
  const { products } = await makeRealThreeProductInputs(false);
  const bundle = buildControlledExperimentBundle({
    profile: LIVE_PROFILE,
    products,
    requireRealData: true,
  });
  assert.equal(bundle.provenanceKind, 'REAL_PENDING_OPERATOR_CONFIRMATION');
  assert.equal(bundle.realBenchmarkReady, false);
});

test('DG-G2-REF-01: normalizes EXIF orientation and strips metadata from reference derivatives', async () => {
  const rotated = await makeValidJpeg(1200, 800, 6);
  const prep = await prepareReferenceDerivativeFromBuffer({
    bytes: rotated,
    mediaId: 'ref_exif',
    inputOrder: 0,
    provenanceKind: 'REAL_AUTHORIZED',
    visuallyReviewed: true,
    userConfirmedIdentity: 'MATCH',
    explicitRoles: ['FRONT'],
    profile: LIVE_PROFILE,
  });
  // EXIF orientation 6 rotates 1200x800 -> portrait 683x1024
  assert.ok(prep.derivative.derivativeDimensions.height > prep.derivative.derivativeDimensions.width);
  assert.equal(prep.derivative.derivativeDimensions.height, 1024);
  const meta = await sharp(prep.derivative.derivativeBuffer).metadata();
  assert.equal(meta.exif, undefined);
});

test('DG-G2-REF-02: enforces minimum (<16px) and maximum (>4096px) reference dimension constraints', async () => {
  const tooSmall = await makeValidJpeg(8, 8);
  await assert.rejects(
    () => prepareReferenceDerivativeFromBuffer({
      bytes: tooSmall,
      mediaId: 'ref_small',
      inputOrder: 0,
      provenanceKind: 'REAL_AUTHORIZED',
      profile: LIVE_PROFILE,
    }),
    /DESIGN_REFERENCE_INVALID/,
  );

  const tooLarge = await makeValidJpeg(4200, 600);
  await assert.rejects(
    () => prepareReferenceDerivativeFromBuffer({
      bytes: tooLarge,
      mediaId: 'ref_large',
      inputOrder: 0,
      provenanceKind: 'REAL_AUTHORIZED',
      profile: LIVE_PROFILE,
    }),
    /DESIGN_REFERENCE_INVALID/,
  );
});

test('DG-G2-REF-03: rejects corrupted or non-image bytes', async () => {
  const garbage = Buffer.from('not-a-valid-image-payload', 'utf8');
  await assert.rejects(
    () => prepareReferenceDerivativeFromBuffer({
      bytes: garbage,
      mediaId: 'ref_bad',
      inputOrder: 0,
      provenanceKind: 'REAL_AUTHORIZED',
      profile: LIVE_PROFILE,
    }),
    /DESIGN_REFERENCE_INVALID/,
  );
});

test('DG-G2-REF-04: unreviewed image defaults honestly to UNKNOWN identity and empty semantic roles', async () => {
  const buf = await makeValidJpeg(800, 1000);
  const prep = await prepareReferenceDerivativeFromBuffer({
    bytes: buf,
    mediaId: 'ref_unreviewed',
    inputOrder: 0,
    provenanceKind: 'REAL_AUTHORIZED',
    visuallyReviewed: false,
    profile: LIVE_PROFILE,
  });
  assert.equal(prep.mediaInput.userConfirmedIdentity, 'UNKNOWN');
  assert.equal(prep.mediaInput.explicitRoles?.length ?? 0, 0);
});

test('DG-G2-REF-05: agent visual inspection alone cannot satisfy operator confirmation gate', () => {
  const res = auditProductIndependence(
    makeCandidate({ operatorIdentityConfirmed: false }),
    makeInventory(),
  );
  assert.equal(res.heldOutStatus, 'VERIFIED_DISJOINT');
  assert.equal(res.eligibleForRealBenchmark, false);
  assert.ok(res.knownLimitations.some(l => l.includes('Operator identity confirmation is pending')));
});

test('DG-G2-REF-06: MISMATCH and UNUSABLE references are excluded from conditioning but accounted in coverage ledger', async () => {
  const bufFront = await makeValidJpeg(800, 1000);
  const bufMismatch = await makeValidJpeg(820, 1000);
  const bufUnusable = await makeValidJpeg(840, 1000);
  const front = await prepareReferenceDerivativeFromBuffer({
    bytes: bufFront,
    mediaId: 'ref_front',
    inputOrder: 0,
    provenanceKind: 'REAL_AUTHORIZED',
    visuallyReviewed: true,
    userConfirmedIdentity: 'MATCH',
    explicitRoles: ['FRONT'],
    quality: 'USABLE',
    profile: LIVE_PROFILE,
  });
  const mismatch = await prepareReferenceDerivativeFromBuffer({
    bytes: bufMismatch,
    mediaId: 'ref_mismatch',
    inputOrder: 1,
    provenanceKind: 'REAL_AUTHORIZED',
    visuallyReviewed: true,
    userConfirmedIdentity: 'MISMATCH',
    explicitRoles: ['FRONT'],
    quality: 'USABLE',
    profile: LIVE_PROFILE,
  });
  const unusable = await prepareReferenceDerivativeFromBuffer({
    bytes: bufUnusable,
    mediaId: 'ref_unusable',
    inputOrder: 2,
    provenanceKind: 'REAL_AUTHORIZED',
    visuallyReviewed: true,
    userConfirmedIdentity: 'MATCH',
    explicitRoles: ['UNCLASSIFIED'],
    quality: 'UNUSABLE',
    profile: LIVE_PROFILE,
  });
  const inputs = [front.mediaInput, mismatch.mediaInput, unusable.mediaInput];
  const pool = buildValidatedEvidencePool({
    inputRevision: 'rev-g2-ref-06',
    textual: {
      brand: 'Test',
      name: 'Serum',
      category: 'Skincare',
      themeId: 'clinical-science',
      requestedRoles: ['hero'],
    },
    mediaInputs: inputs,
    primaryMediaId: 'ref_front',
    profile: LIVE_PROFILE,
  });
  assert.equal(pool.coverageLedger.summary.totalSelected, 3);
  assert.deepEqual(pool.usableIdentityMediaIds, ['ref_front']);
});

test('DG-G2-EXP-01: classifies COMMON_CAPABILITY_COMPARISON vs EXTENDED_CAPABILITY_COMPARISON accurately', async () => {
  const { products } = await makeRealThreeProductInputs(true);
  const bundle = buildControlledExperimentBundle({ profile: LIVE_PROFILE, products, requireRealData: true });
  const ext = bundle.entries.filter(e => e.comparisonGroup === 'EXTENDED_CAPABILITY_COMPARISON');
  const common = bundle.entries.filter(e => e.comparisonGroup === 'COMMON_CAPABILITY_COMPARISON');
  assert.equal(ext.length, 6); // P01_SERUM 3 pairs x 2 conditions
  assert.equal(common.length, 12); // P02 + P03 6 pairs x 2 conditions
  assert.ok(ext.every(e => e.pairIntegrityStatus === 'BASELINE_REPRESENTATION_LIMITATION'));
  assert.ok(common.every(e => e.pairIntegrityStatus === 'MATCHED_EXECUTABLE_PAIR'));
});

test('DG-G2-EXP-02: preserves frozen Compiler v1 and v2.1 version tags', async () => {
  const { products } = await makeRealThreeProductInputs(true);
  const bundle = buildControlledExperimentBundle({ profile: LIVE_PROFILE, products, requireRealData: true });
  const condA = bundle.entries.filter(e => e.conditionId === 'CONDITION_A_V1');
  const condB = bundle.entries.filter(e => e.conditionId === 'CONDITION_B_V2_1');
  assert.ok(condA.every(e => e.compilerVersion === 'design-image-compiler.v1'));
  assert.ok(condB.every(e => e.compilerVersion === 'design-image-compiler.v2.1'));
});

test('DG-G2-EXP-03: FILE_BYTES source provenance changes on any single-byte modification to compiler or dependency', () => {
  const baseContents: Record<string, Buffer> = {};
  for (const rel of [...V1_SOURCE_FILES, ...V21_SOURCE_FILES]) {
    baseContents[rel] = Buffer.from(`content:${rel}`, 'utf8');
  }
  const extraA = { 'ai/src/design-generation/theme-dna.ts': Buffer.from('dna-v1', 'utf8') };
  const extraB = { 'ai/src/design-generation/theme-dna.ts': Buffer.from('dna-v2', 'utf8') };
  const p1 = computeCompilerSourceProvenance({ sourceContents: baseContents, extraDependencyContents: extraA });
  const p2 = computeCompilerSourceProvenance({ sourceContents: baseContents, extraDependencyContents: extraB });
  assert.equal(p1.provenanceCaptureMode, 'FILE_BYTES');
  assert.equal(p1.v1SourceDigest, p2.v1SourceDigest);
  assert.notEqual(p1.v21SourceDigest, p2.v21SourceDigest);
});

test('DG-G2-EXP-04: locks identical seed, references, sampling, resolution, modelDigest, and workflowDigest across pair', async () => {
  const { products } = await makeRealThreeProductInputs(true);
  const bundle = buildControlledExperimentBundle({ profile: LIVE_PROFILE, products, requireRealData: true });
  for (const pair of bundle.pairReports) {
    const a = bundle.entries.find(e => e.pairId === pair.pairId && e.conditionId === 'CONDITION_A_V1')!;
    const b = bundle.entries.find(e => e.pairId === pair.pairId && e.conditionId === 'CONDITION_B_V2_1')!;
    assert.equal(a.seed, b.seed);
    assert.deepEqual(a.referenceOrder, b.referenceOrder);
    assert.deepEqual(a.referenceContentDigests, b.referenceContentDigests);
    assert.deepEqual(a.sampling, b.sampling);
    assert.deepEqual(a.resolution, b.resolution);
    assert.equal(a.modelDigest, b.modelDigest);
    assert.equal(a.workflowDigest, b.workflowDigest);
  }
});

test('DG-G2-EXP-05: requireRealData=true refuses synthetic products without silent fallback', async () => {
  const { products } = await makeRealThreeProductInputs(true);
  const syntheticSelection = auditProductIndependence(
    makeCandidate({ provenanceKind: 'SYNTHETIC', rightsOrAuthorizationStatus: 'SYNTHETIC_FIXTURE_ONLY' }),
    makeInventory(),
  );
  const badProducts = [{ ...products[0], selection: syntheticSelection }, products[1], products[2]];
  assert.throws(
    () => buildControlledExperimentBundle({ profile: LIVE_PROFILE, products: badProducts, requireRealData: true }),
    /DESIGN_REAL_DATA_REQUIRED/,
  );
});

test('DG-G2-EXP-06: buildExperimentFreezeManifest is deterministic and records provenanceKind and sorted digests', async () => {
  const { products } = await makeRealThreeProductInputs(false);
  const bundle = buildControlledExperimentBundle({ profile: LIVE_PROFILE, products, requireRealData: true });
  const f1 = buildExperimentFreezeManifest(bundle, { b: '222', a: '111' });
  const f2 = buildExperimentFreezeManifest(bundle, { a: '111', b: '222' });
  assert.equal(f1.freezeDigest, f2.freezeDigest);
  assert.deepEqual(Object.keys(f1.artifactDigests), ['a', 'b']);
  assert.equal(f1.provenanceKind, 'REAL_PENDING_OPERATOR_CONFIRMATION');
  assert.equal(f1.realBenchmarkReady, false);
});

test('DG-G2-EXP-07: secret-leak guard rejects credential patterns inside shareable manifests', async () => {
  const { products } = await makeRealThreeProductInputs(true);
  const leaked = [{
    ...products[0],
    selection: {
      ...products[0].selection,
      selectionRationale: 'leaked Bearer SuperSecretToken12345678',
    },
  }, products[1], products[2]];
  assert.throws(
    () => buildControlledExperimentBundle({ profile: LIVE_PROFILE, products: leaked, requireRealData: true }),
    /DESIGN_P05_SHAREABLE_SECRET_LEAK/,
  );
});

test('DG-G2-EXEC-01: offline dry-run validates 18 real requests with zero network calls and disabled live execution', async () => {
  const { products, buffersBySha } = await makeRealThreeProductInputs(true);
  const bundle = buildControlledExperimentBundle({ profile: LIVE_PROFILE, products, requireRealData: true });
  const report = runOfflineExecutionDryRun({
    bundle,
    profile: LIVE_PROFILE,
    referenceBuffersBySha256: buffersBySha,
  });
  assert.equal(report.dryRunPassed, true);
  assert.equal(report.realBenchmarkReady, true);
  assert.equal(report.validatedRequestCount, 18);
  assert.equal(report.networkCallsPerformed, 0);
  assert.equal(report.liveExecutionEnabled, false);
  assert.equal(report.blockers.length, 0);
});

test('DG-G2-EXEC-02: liveExecutionRequested=true is rejected during offline phase', async () => {
  const { products, buffersBySha } = await makeRealThreeProductInputs(true);
  const bundle = buildControlledExperimentBundle({ profile: LIVE_PROFILE, products, requireRealData: true });
  assert.throws(
    () => runOfflineExecutionDryRun({
      bundle,
      profile: LIVE_PROFILE,
      referenceBuffersBySha256: buffersBySha,
      liveExecutionRequested: true,
    }),
    /DESIGN_LIVE_EXECUTION_UNAUTHORIZED/,
  );
});

test('DG-G2-EXEC-03: missing or tampered reference buffer fails offline dry-run', async () => {
  const { products, buffersBySha } = await makeRealThreeProductInputs(true);
  const bundle = buildControlledExperimentBundle({ profile: LIVE_PROFILE, products, requireRealData: true });
  const firstSha = [...buffersBySha.keys()][0];
  const tampered = new Map(buffersBySha);
  tampered.set(firstSha, Buffer.from('corrupted', 'utf8'));
  assert.throws(
    () => runOfflineExecutionDryRun({ bundle, profile: LIVE_PROFILE, referenceBuffersBySha256: tampered }),
    /DESIGN_REFERENCE_INTEGRITY_FAILED/,
  );
  const missing = new Map(buffersBySha);
  missing.delete(firstSha);
  assert.throws(
    () => runOfflineExecutionDryRun({ bundle, profile: LIVE_PROFILE, referenceBuffersBySha256: missing }),
    /DESIGN_REFERENCE_BYTES_MISSING/,
  );
});

test('DG-G2-EXEC-04: FAILED receipt returns TERMINAL_FAILED_NO_AUTO_RETRY distinct from NOT_SUBMITTED replay', () => {
  const unsignedReq = { attemptId: 'att_1', prompt: 'test' };
  const digest = designDigest(unsignedReq);
  const requestBodyJson = JSON.stringify({ ...unsignedReq, requestDigest: digest });
  const failed = planRecoveryAction({
    experimentId: 'exp_g2_test',
    pairId: 'P05_PAIR_01',
    conditionId: 'CONDITION_B_V2_1',
    attemptId: 'att_1',
    workerEpoch: 'epoch_1',
    lastPhase: 'FAILED',
    requestDigest: digest,
    requestBodyJson,
  }, 'epoch_1');
  const notSubmitted = planRecoveryAction({
    experimentId: 'exp_g2_test',
    pairId: 'P05_PAIR_01',
    conditionId: 'CONDITION_B_V2_1',
    attemptId: 'att_1',
    workerEpoch: 'epoch_1',
    lastPhase: 'NOT_SUBMITTED',
    requestDigest: digest,
    requestBodyJson,
  }, 'epoch_1');
  assert.equal(failed.action, 'TERMINAL_FAILED_NO_AUTO_RETRY');
  assert.equal(failed.allowResubmit, false);
  assert.equal(failed.requiresNewExplicitAttempt, true);
  assert.equal(notSubmitted.action, 'REPLAY_IMMUTABLE_REQUEST');
  assert.equal(notSubmitted.recompiled, false);
});

test('DG-G2-EXEC-05: SUCCEEDED, RUNNING/QUEUED, SUBMITTED_UNKNOWN, and epoch-changed receipts map to safe recovery actions', () => {
  const base = {
    experimentId: 'exp_g2_test',
    pairId: 'P05_PAIR_02',
    conditionId: 'CONDITION_B_V2_1' as const,
    attemptId: 'att_2',
    workerEpoch: 'epoch_1',
    requestDigest: '0'.repeat(64),
    requestBodyJson: '{}',
  };
  assert.equal(planRecoveryAction({ ...base, lastPhase: 'SUCCEEDED', outputSha256: 'a'.repeat(64) }, 'epoch_1').action, 'ALREADY_COMPLETED');
  assert.equal(planRecoveryAction({ ...base, lastPhase: 'RUNNING' }, 'epoch_1').action, 'POLL_EXISTING_ATTEMPT_ONLY');
  assert.equal(planRecoveryAction({ ...base, lastPhase: 'QUEUED' }, 'epoch_1').action, 'POLL_EXISTING_ATTEMPT_ONLY');
  assert.equal(planRecoveryAction({ ...base, lastPhase: 'SUBMITTED_UNKNOWN' }, 'epoch_1').action, 'RECONCILE_UNRESOLVED_OUTCOME');
  assert.equal(planRecoveryAction({ ...base, lastPhase: 'RUNNING' }, 'epoch_2').action, 'RECONCILE_UNRESOLVED_OUTCOME');
});

test('DG-G2-EXEC-06: counterbalanced execution schedule deterministically alternates A/B order across pairs', async () => {
  const { products, buffersBySha } = await makeRealThreeProductInputs(true);
  const bundle = buildControlledExperimentBundle({ profile: LIVE_PROFILE, products, requireRealData: true });
  const r1 = runOfflineExecutionDryRun({ bundle, profile: LIVE_PROFILE, referenceBuffersBySha256: buffersBySha, executionOrderSeed: 42 });
  const r2 = runOfflineExecutionDryRun({ bundle, profile: LIVE_PROFILE, referenceBuffersBySha256: buffersBySha, executionOrderSeed: 42 });
  assert.deepEqual(r1.executionPlan, r2.executionPlan);
  const aFirst = r1.executionPlan.filter((_, idx) => idx % 2 === 0 && r1.executionPlan[idx].conditionId === 'CONDITION_A_V1').length;
  const bFirst = r1.executionPlan.filter((_, idx) => idx % 2 === 0 && r1.executionPlan[idx].conditionId === 'CONDITION_B_V2_1').length;
  assert.ok(aFirst > 0 && bFirst > 0);
});
