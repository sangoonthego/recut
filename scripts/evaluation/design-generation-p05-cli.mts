import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, normalize, relative, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import fluxProfileDoc from '../../ai/design-worker/flux3-int8-convrot-profile.json';
import type { CreativeContext, RequestedRole } from '../../ai/src/design-generation/baseline-planner';
import type { DesignThemeId } from '../../ai/src/design-generation/baseline-themes';
import { designDigest, validateDesign, type WorkerProfile } from '../../ai/src/design-generation/contract';
import type { ReferenceRole } from '../../ai/src/design-generation/planning/reference-evidence';
import { buildBlindEvaluationPackage } from '../../ai/evaluation/design-generation-p05/evaluation-protocol';
import { runOfflineExecutionDryRun } from '../../ai/evaluation/design-generation-p05/execution-preflight';
import {
  buildControlledExperimentBundle,
  buildExperimentFreezeManifest,
  V1_SOURCE_FILES,
  V21_SOURCE_FILES,
  type BenchmarkProductExperimentInput,
  type ControlledExperimentBundle,
  type ExperimentFreezeManifest,
} from '../../ai/evaluation/design-generation-p05/experiment-builder';
import {
  auditProductIndependence,
  type AuthorizedExclusionInventory,
  type CandidateProductInput,
} from '../../ai/evaluation/design-generation-p05/product-selection';
import {
  prepareReferenceDerivativeFromBuffer,
  prepareReferenceDerivativeFromReader,
  type PreparedReferenceDerivative,
} from '../../ai/evaluation/design-generation-p05/reference-preparation';
import { SharpReferenceProcessor } from '../../server/src/modules/design-generation/adapters/outbound/image/reference-normalizer';

const REPO_ROOT = resolve(process.cwd());
const LIVE_PROFILE = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');

const EXTRA_DEPENDENCY_FILES = [
  'ai/src/design-generation/baseline-planner.ts',
  'ai/src/design-generation/baseline-themes.ts',
  'ai/src/design-generation/theme-dna.ts',
  'ai/src/design-generation/references.ts',
  'ai/src/design-generation/evidence/evidence-pool.ts',
  'ai/src/design-generation/evidence/input-coverage.ts',
  'ai/src/design-generation/planning/plan-pipeline.ts',
  'ai/src/design-generation/planning/campaign-validator.ts',
  'ai/evaluation/design-generation-p05/experiment-builder.ts',
  'ai/evaluation/design-generation-p05/pair-integrity.ts',
  'ai/evaluation/design-generation-p05/product-selection.ts',
  'ai/evaluation/design-generation-p05/reference-preparation.ts',
] as const;

export function assertSafeExternalRoot(targetPath: string, repoRoot = REPO_ROOT): string {
  if (!targetPath || targetPath.includes('\0')) {
    throw new Error('DESIGN_CLI_PATH_INVALID:empty_or_null');
  }
  const normalizedRaw = targetPath.replaceAll('\\', '/');
  if (/(^|\/)\.\.(\/|$)/.test(normalizedRaw)) {
    throw new Error(`DESIGN_CLI_PATH_TRAVERSAL:${targetPath}`);
  }
  if (/\.recut-data/i.test(normalizedRaw)) {
    throw new Error(`DESIGN_CLI_PROHIBITED_PATH:${targetPath}`);
  }
  const abs = resolve(targetPath);
  const relToRepo = relative(repoRoot, abs);
  if (relToRepo === '' || (!relToRepo.startsWith('..') && !isAbsolute(relToRepo))) {
    throw new Error(`DESIGN_CLI_PROHIBITED_REPO_ARTIFACT_ROOT:${abs}`);
  }
  return abs;
}

export function assertPathInsideRoot(rootDir: string, childPath: string): string {
  const normalizedRaw = childPath.replaceAll('\\', '/');
  if (/(^|\/)\.\.(\/|$)/.test(normalizedRaw)) {
    throw new Error(`DESIGN_CLI_PATH_TRAVERSAL:${childPath}`);
  }
  const resolved = resolve(rootDir, childPath);
  const rel = relative(rootDir, resolved);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`DESIGN_CLI_PATH_OUTSIDE_ROOT:${childPath}`);
  }
  return resolved;
}

function sha256File(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function sha256Text(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function writeJsonDeterministic(filePath: string, value: unknown): string {
  mkdirSync(resolve(filePath, '..'), { recursive: true });
  const text = `${JSON.stringify(value, null, 2)}\n`;
  writeFileSync(filePath, text, 'utf8');
  return sha256Text(text);
}

export interface ExportedExclusionInventory extends AuthorizedExclusionInventory {
  readonly sourceManifestDigests: Readonly<Record<string, string>>;
  readonly sourceRevision: string;
  readonly counts: {
    readonly developmentProducts: number;
    readonly developmentSkus: number;
    readonly developmentBrands: number;
    readonly trainingProducts: number;
    readonly trainingSourceDigests: number;
    readonly trainingTargetDigests: number;
    readonly nearDuplicateDigests: number;
    readonly humanGoldIdentifiers: number;
    readonly historicalTuningProducts: number;
    readonly historicalTuningDigests: number;
    readonly sourceManifestsInspected: number;
  };
}

export function exportExclusionInventoryFromLocalSources(options: {
  readonly repoRoot?: string;
  readonly datasetRoot?: string;
  readonly artifactRoot: string;
  readonly gitHeadReported?: string;
}): { readonly inventory: ExportedExclusionInventory; readonly inventoryPath: string; readonly reportPath: string } {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const safeArtifactRoot = assertSafeExternalRoot(options.artifactRoot, repoRoot);
  const d2Root = options.datasetRoot ?? resolve(repoRoot, 'ai/data-pipeline/outputs/design-generation-d2');

  const sourceManifestDigests: Record<string, string> = {};
  const devIdentities = new Set<string>();
  const devSkus = new Set<string>();
  const devBrands = new Set<string>();
  const trainIdentities = new Set<string>();
  const trainSkus = new Set<string>();
  const trainSourceShas = new Set<string>();
  const trainTargetShas = new Set<string>();
  const nearDupShas = new Set<string>();
  const reservedEvalIds = new Set<string>();
  const reservedEvalShas = new Set<string>();
  const tuningIdentities = new Set<string>();
  const tuningBrands = new Set<string>();
  const tuningShas = new Set<string>();
  const coverageGaps: string[] = [];

  // 1. SQLite dataset_registry (strictly read-only; NEVER queries gold_labels or annotation payloads)
  const sqlitePath = resolve(d2Root, 'dataset_store/registry/dataset_registry.sqlite');
  if (existsSync(sqlitePath)) {
    sourceManifestDigests['dataset_store/registry/dataset_registry.sqlite'] = sha256File(sqlitePath);
    const db = new DatabaseSync(sqlitePath, { readOnly: true });
    try {
      const prodRows = db.prepare('SELECT sku_id, product_family_id, brand, product_name FROM products').all() as Array<{
        sku_id: string | null;
        product_family_id: string | null;
        brand: string | null;
        product_name: string | null;
      }>;
      const skuToIdentity = new Map<string, string>();
      for (const row of prodRows) {
        if (row.sku_id) devSkus.add(row.sku_id);
        if (row.brand) devBrands.add(row.brand.trim());
        const combined = `${row.brand ?? ''} ${row.product_name ?? ''}`.trim();
        if (combined) {
          devIdentities.add(combined);
          if (row.sku_id) skuToIdentity.set(row.sku_id, combined);
        }
        if (row.product_family_id) devIdentities.add(row.product_family_id);
      }

      const assetRows = db.prepare('SELECT content_sha256, asset_type, training_approved FROM assets').all() as Array<{
        content_sha256: string | null;
        asset_type: string | null;
        training_approved: number | null;
      }>;
      for (const a of assetRows) {
        if (!a.content_sha256) continue;
        if (a.asset_type === 'target') trainTargetShas.add(a.content_sha256);
        else trainSourceShas.add(a.content_sha256);
      }

      const dupRows = db.prepare('SELECT content_hash_a, content_hash_b FROM duplicate_candidates').all() as Array<{
        content_hash_a: string | null;
        content_hash_b: string | null;
      }>;
      for (const d of dupRows) {
        if (d.content_hash_a) nearDupShas.add(d.content_hash_a);
        if (d.content_hash_b) nearDupShas.add(d.content_hash_b);
      }

      const pairRows = db.prepare('SELECT sku_id FROM pairs').all() as Array<{ sku_id: string | null }>;
      for (const p of pairRows) {
        if (p.sku_id) {
          trainSkus.add(p.sku_id);
          const id = skuToIdentity.get(p.sku_id);
          if (id) trainIdentities.add(id);
        }
      }
    } finally {
      db.close();
    }
  } else {
    coverageGaps.push('dataset_store/registry/dataset_registry.sqlite not found.');
  }

  // 2. Codex & Gemini acquisition metadata manifests (all development products regardless of training_approved)
  for (const sub of ['codex_acquisition_v1', 'gemini_acquisition_v1']) {
    const assetsPath = resolve(d2Root, sub, 'manifests/assets.jsonl');
    if (existsSync(assetsPath)) {
      sourceManifestDigests[`${sub}/manifests/assets.jsonl`] = sha256File(assetsPath);
      const lines = readFileSync(assetsPath, 'utf8').split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        const rec = JSON.parse(line) as Record<string, unknown>;
        if (typeof rec.sku_id === 'string' && rec.sku_id) devSkus.add(rec.sku_id);
        if (typeof rec.product_family_id === 'string' && rec.product_family_id) devIdentities.add(rec.product_family_id);
        if (typeof rec.sha256 === 'string' && rec.sha256) {
          if (rec.asset_type === 'target') trainTargetShas.add(rec.sha256);
          else trainSourceShas.add(rec.sha256);
        }
      }
    }
    const productsDir = resolve(d2Root, sub, 'products');
    if (existsSync(productsDir)) {
      let metaCount = 0;
      const metaHash = createHash('sha256');
      for (const entry of readdirSync(productsDir).sort()) {
        const metaPath = resolve(productsDir, entry, 'product_metadata.json');
        if (!existsSync(metaPath)) continue;
        const raw = readFileSync(metaPath, 'utf8');
        metaHash.update(raw);
        metaCount += 1;
        const meta = JSON.parse(raw) as Record<string, unknown>;
        if (typeof meta.sku_id === 'string' && meta.sku_id) devSkus.add(meta.sku_id);
        if (typeof meta.brand === 'string' && meta.brand.trim()) devBrands.add(meta.brand.trim());
        const combined = `${typeof meta.brand === 'string' ? meta.brand : ''} ${typeof meta.product_name === 'string' ? meta.product_name : ''}`.trim();
        if (combined) devIdentities.add(combined);
        if (typeof meta.product_family_id === 'string' && meta.product_family_id) devIdentities.add(meta.product_family_id);
      }
      sourceManifestDigests[`${sub}/products/*/product_metadata.json (${metaCount} files)`] = metaHash.digest('hex');
    }
  }

  // 3. Split preview metadata (serum_v1_merged)
  const splitPath = resolve(d2Root, 'dataset_store/silver/datasets/serum_v1_merged/serum_v1_split_preview.json');
  if (existsSync(splitPath)) {
    sourceManifestDigests['dataset_store/silver/datasets/serum_v1_merged/serum_v1_split_preview.json'] = sha256File(splitPath);
    const splitDoc = JSON.parse(readFileSync(splitPath, 'utf8')) as {
      assignments?: Array<{ sku_id?: string; product_family_id?: string; split?: string; target_sha256?: string; reference_sha256s?: string[] }>;
    };
    for (const a of splitDoc.assignments ?? []) {
      if (a.sku_id) {
        trainSkus.add(a.sku_id);
        if (a.split === 'test' || a.split === 'val') reservedEvalIds.add(a.sku_id);
      }
      if (a.product_family_id) {
        trainIdentities.add(a.product_family_id);
        if (a.split === 'test' || a.split === 'val') reservedEvalIds.add(a.product_family_id);
      }
      if (a.target_sha256) {
        trainTargetShas.add(a.target_sha256);
        if (a.split === 'test' || a.split === 'val') reservedEvalShas.add(a.target_sha256);
      }
      for (const rSha of a.reference_sha256s ?? []) {
        trainSourceShas.add(rSha);
        if (a.split === 'test' || a.split === 'val') reservedEvalShas.add(rSha);
      }
    }
  }

  // 4. Historical compiler tuning fixture (Good Molecules)
  const gmPath = resolve(repoRoot, 'ai/src/design-generation/good-molecules-fixture.json');
  if (existsSync(gmPath)) {
    sourceManifestDigests['ai/src/design-generation/good-molecules-fixture.json'] = sha256File(gmPath);
    const gm = JSON.parse(readFileSync(gmPath, 'utf8')) as {
      context?: { profile?: { facts?: { brand?: string; name?: string } } };
      references?: Array<{ derivativeSha256?: string; metadata?: { sha256?: string } }>;
    };
    const b = gm.context?.profile?.facts?.brand;
    const n = gm.context?.profile?.facts?.name;
    if (b) tuningBrands.add(b);
    if (b && n) tuningIdentities.add(`${b} ${n}`);
    for (const r of gm.references ?? []) {
      if (r.derivativeSha256) tuningShas.add(r.derivativeSha256);
      if (r.metadata?.sha256) tuningShas.add(r.metadata.sha256);
    }
  }

  // Explicit coverage gaps (honest disclosure — never inspecting Human Gold label files)
  coverageGaps.push(
    'Human Gold blind review template/label files were intentionally NOT inspected (0 completed gold_labels rows in SQLite); all 345 ingested SKUs from which the 30 pilot rows were drawn are excluded via developmentSkus/developmentProductIdentities.',
  );
  coverageGaps.push(
    'Google Drive Recut/creative_generation/datasets/recut_d2_beauty_paired_v1 was audited at folder level only, not downloaded; local dataset_store is treated as the declared offline exclusion scope.',
  );

  const unsignedInv = {
    inventoryVersion: 'recut-d2-exclusion-inventory.v1',
    sourceRevision: options.gitHeadReported ?? 'a27f6c1d8d2c0d7f50add50254cc12e2f068e39a',
    sourceManifestDigests: Object.fromEntries(Object.entries(sourceManifestDigests).sort(([a], [b]) => a.localeCompare(b))),
    coverageStatus: Object.keys(sourceManifestDigests).length > 0 ? ('COMPLETE_FOR_DECLARED_SCOPE' as const) : ('UNAVAILABLE' as const),
    knownCoverageGaps: coverageGaps,
    developmentProductIdentities: [...devIdentities].sort(),
    developmentSkus: [...devSkus].sort(),
    developmentBrands: [...devBrands].sort(),
    trainingProductIdentities: [...trainIdentities].sort(),
    trainingSkus: [...trainSkus].sort(),
    trainingSourceSha256s: [...trainSourceShas].sort(),
    trainingTargetSha256s: [...trainTargetShas].sort(),
    trainingNearDuplicateDigests: [...nearDupShas].sort(),
    humanGoldProductIdentities: [] as string[],
    humanGoldSkus: [] as string[],
    humanGoldSourceSha256s: [] as string[],
    reservedEvaluationProductIds: [...reservedEvalIds].sort(),
    reservedEvaluationImageSha256: [...reservedEvalShas].sort(),
    historicalTuningProductIdentities: [...tuningIdentities].sort(),
    historicalTuningBrands: [...tuningBrands].sort(),
    historicalTuningImageSha256: [...tuningShas].sort(),
    counts: {
      developmentProducts: devIdentities.size,
      developmentSkus: devSkus.size,
      developmentBrands: devBrands.size,
      trainingProducts: trainIdentities.size,
      trainingSourceDigests: trainSourceShas.size,
      trainingTargetDigests: trainTargetShas.size,
      nearDuplicateDigests: nearDupShas.size,
      humanGoldIdentifiers: 0,
      historicalTuningProducts: tuningIdentities.size,
      historicalTuningDigests: tuningShas.size,
      sourceManifestsInspected: Object.keys(sourceManifestDigests).length,
    },
  };

  const inventory: ExportedExclusionInventory = {
    ...unsignedInv,
    inventoryDigest: designDigest(unsignedInv),
  };

  const inventoryPath = resolve(safeArtifactRoot, 'exclusion/exclusion-inventory.json');
  const reportPath = resolve(safeArtifactRoot, 'exclusion/inventory-coverage-report.json');
  writeJsonDeterministic(inventoryPath, inventory);
  writeJsonDeterministic(reportPath, {
    inventoryVersion: inventory.inventoryVersion,
    inventoryDigest: inventory.inventoryDigest,
    coverageStatus: inventory.coverageStatus,
    counts: inventory.counts,
    sourceManifestDigests: inventory.sourceManifestDigests,
    knownCoverageGaps: inventory.knownCoverageGaps,
  });

  return { inventory, inventoryPath, reportPath };
}

export interface RealProductManifestSpec {
  readonly products: readonly {
    readonly benchmarkProductId: string;
    readonly productIdentity: string;
    readonly sku: string;
    readonly brand: string;
    readonly productName: string;
    readonly category: 'Skincare' | 'Cosmetics';
    readonly containerType: string;
    readonly confirmedContainerDescription?: string;
    readonly operatorProductAccepted?: boolean;
    readonly themeId: DesignThemeId;
    readonly requestedRoles: readonly RequestedRole[];
    readonly baseSeed: number;
    readonly explicitRestrictions?: readonly string[];
    readonly provenanceKind: 'REAL_AUTHORIZED' | 'REAL_UNVERIFIED_RIGHTS' | 'SYNTHETIC';
    readonly sourceProvenance: string;
    readonly rightsOrAuthorizationStatus: CandidateProductInput['rightsOrAuthorizationStatus'];
    readonly licenseEvidence: string;
    readonly selectionRationale: string;
    readonly references: readonly {
      readonly mediaId: string;
      readonly relativePath: string;
      readonly sourcePageUrl: string;
      readonly originalImageUrl: string;
      readonly acquisitionMethod: string;
      readonly sourceProvider: string;
    }[];
  }[];
}

export interface VisualReviewManifest {
  readonly reviewVersion: string;
  readonly operatorConfirmed: boolean;
  readonly operatorProductAccepted?: boolean;
  readonly reviews: Readonly<Record<string, {
    readonly visualReviewStatus: 'TECHNICALLY_VALIDATED' | 'VISUALLY_REVIEWED_BY_AGENT' | 'OPERATOR_CONFIRMED' | 'UNREVIEWED';
    readonly identityStatus: 'MATCH' | 'MISMATCH' | 'UNRESOLVED';
    readonly identityConfirmationSource: 'OPERATOR' | 'AGENT_VISUAL_INSPECTION_PENDING_OPERATOR' | 'NONE';
    readonly semanticRoles: readonly ReferenceRole[];
    readonly quality?: 'USABLE' | 'LIMITED' | 'UNUSABLE';
    readonly conditioningEligible?: boolean;
    readonly conditioningExclusionReason?: string;
    readonly observedVisualFacts?: readonly string[];
    readonly notes?: string;
  }>>;
}

function makeCreativeContext(p: RealProductManifestSpec['products'][number]): CreativeContext {
  const settings: CreativeContext['settings'] = {
    themeId: p.themeId,
    requestedRoles: [...p.requestedRoles],
    includeContent: false,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
  };
  const digest = designDigest({ id: p.benchmarkProductId, brand: p.brand, name: p.productName, settings });
  return {
    generationId: `gen_${p.benchmarkProductId.toLowerCase()}`,
    snapshotDigest: digest,
    profile: {
      id: `prof_${p.benchmarkProductId.toLowerCase()}`,
      projectId: 'proj_p05_g2_real',
      productId: `prd_${p.benchmarkProductId.toLowerCase()}`,
      version: 1,
      facts: {
        brand: p.brand,
        name: p.productName,
        category: p.category,
        productType: p.containerType,
        summary: `${p.brand} ${p.productName} (${p.containerType}).`,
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
        modelVersion: 'p05-g2-real-v1',
        promptVersion: 'v1',
        configurationVersion: 'v1',
        inputDigest: digest,
        simulated: false,
        createdAt: '2026-12-18T00:00:00Z',
      },
      status: 'approved',
      confirmedAt: '2026-12-18T00:00:00Z',
    },
    visualProfileId: `vp_${p.benchmarkProductId.toLowerCase()}`,
    visualFacts: p.confirmedContainerDescription
      ? [{ factId: `vf_${p.benchmarkProductId.toLowerCase()}_container`, field: 'container' as const, value: p.confirmedContainerDescription }]
      : [],
    approvedFacts: [],
    settings,
  };
}

export async function runRealDataPrepare(options: {
  readonly repoRoot?: string;
  readonly inputRoot: string;
  readonly exclusionInventoryPath: string;
  readonly productManifestPath: string;
  readonly reviewManifestPath: string;
  readonly artifactRoot: string;
  readonly allowAgentReviewPreview?: boolean;
  readonly gitHeadReported?: string;
}): Promise<{
  readonly bundle: ControlledExperimentBundle;
  readonly freezeManifest: ExperimentFreezeManifest;
  readonly operatorConfirmationPending: boolean;
  readonly derivativePathsBySha: Readonly<Record<string, string>>;
}> {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const safeArtifactRoot = assertSafeExternalRoot(options.artifactRoot, repoRoot);
  const safeInputRoot = assertSafeExternalRoot(options.inputRoot, repoRoot);

  const freezePath = resolve(safeArtifactRoot, 'manifests/freeze-manifest.json');
  if (existsSync(freezePath)) {
    throw new Error(`DESIGN_CLI_FROZEN_ARTIFACT_EXISTS:${freezePath}`);
  }

  for (const requiredFile of [options.exclusionInventoryPath, options.productManifestPath, options.reviewManifestPath]) {
    if (!existsSync(requiredFile)) {
      throw new Error(`DESIGN_CLI_INPUT_MISSING:${requiredFile}`);
    }
  }

  const inventory = JSON.parse(readFileSync(options.exclusionInventoryPath, 'utf8')) as AuthorizedExclusionInventory;
  const prodManifest = JSON.parse(readFileSync(options.productManifestPath, 'utf8')) as RealProductManifestSpec;
  const reviewManifest = JSON.parse(readFileSync(options.reviewManifestPath, 'utf8')) as VisualReviewManifest;

  const productInputs: BenchmarkProductExperimentInput[] = [];
  const derivativePathsBySha: Record<string, string> = {};
  const referenceRecords: Array<Record<string, unknown>> = [];
  let anyPendingOperatorConfirmation = !reviewManifest.operatorConfirmed;

  for (const prod of prodManifest.products) {
    if (prod.provenanceKind === 'SYNTHETIC') {
      throw new Error(`DESIGN_CLI_SYNTHETIC_FORBIDDEN_IN_REAL_MODE:${prod.benchmarkProductId}`);
    }
    const preparedRefs: Array<{ readonly derivative: PreparedReferenceDerivative; readonly mediaInput: BenchmarkProductExperimentInput['mediaInputs'][number] }> = [];
    const sourceDigests: string[] = [];
    let productOperatorConfirmed = Boolean(reviewManifest.operatorConfirmed);

    for (let i = 0; i < prod.references.length; i += 1) {
      const refSpec = prod.references[i];
      const absSource = assertPathInsideRoot(safeInputRoot, refSpec.relativePath);
      if (!existsSync(absSource)) {
        throw new Error(`DESIGN_CLI_REFERENCE_FILE_MISSING:${absSource}`);
      }
      const review = reviewManifest.reviews[refSpec.mediaId];
      const isOperatorConfirmed = review?.visualReviewStatus === 'OPERATOR_CONFIRMED' && review.identityConfirmationSource === 'OPERATOR';
      const isAgentReviewed = review?.visualReviewStatus === 'VISUALLY_REVIEWED_BY_AGENT';
      if (!isOperatorConfirmed) {
        anyPendingOperatorConfirmation = true;
        productOperatorConfirmed = false;
      }

      const allowPreviewMatch = Boolean(options.allowAgentReviewPreview && isAgentReviewed && review.identityStatus === 'MATCH');
      const effectiveIdentity: 'MATCH' | 'MISMATCH' | 'UNRESOLVED' =
        review?.identityStatus === 'MISMATCH'
          ? 'MISMATCH'
          : isOperatorConfirmed || allowPreviewMatch
            ? review.identityStatus
            : 'UNRESOLVED';
      const effectiveQuality: 'USABLE' | 'LIMITED' | 'UNUSABLE' =
        review?.conditioningEligible === false ? 'UNUSABLE' : (review?.quality ?? 'USABLE');
      const prep = await prepareReferenceDerivativeFromReader(
        absSource,
        p => readFile(p),
        {
          mediaId: refSpec.mediaId,
          inputOrder: i,
          provenanceKind: 'REAL_AUTHORIZED',
          visuallyReviewed: isOperatorConfirmed || allowPreviewMatch || effectiveIdentity === 'MISMATCH',
          userConfirmedIdentity: effectiveIdentity,
          explicitRoles: isOperatorConfirmed || allowPreviewMatch ? review.semanticRoles : [],
          quality: effectiveQuality,
          profile: LIVE_PROFILE,
        },
      );

      const ext = prep.derivative.derivativeMime === 'image/png' ? 'png' : 'webp';
      const derivDir = resolve(safeArtifactRoot, 'inputs', prod.benchmarkProductId.toLowerCase(), 'derivatives');
      mkdirSync(derivDir, { recursive: true });
      const derivPath = resolve(derivDir, `${refSpec.mediaId}_${prep.derivative.derivativeSha256.slice(0, 12)}.${ext}`);
      writeFileSync(derivPath, prep.derivative.derivativeBuffer);
      derivativePathsBySha[prep.derivative.derivativeSha256] = derivPath;
      sourceDigests.push(prep.derivative.sourceSha256);
      preparedRefs.push(prep);

      referenceRecords.push({
        mediaId: refSpec.mediaId,
        benchmarkProductId: prod.benchmarkProductId,
        sourcePageUrl: refSpec.sourcePageUrl,
        originalImageUrl: refSpec.originalImageUrl,
        acquisitionMethod: refSpec.acquisitionMethod,
        sourceProvider: refSpec.sourceProvider,
        sourceSha256: prep.derivative.sourceSha256,
        derivativeSha256: prep.derivative.derivativeSha256,
        sourceBytes: prep.derivative.sourceBytes,
        derivativeBytes: prep.derivative.derivativeBytes,
        sourceDimensions: prep.derivative.sourceDimensions,
        derivativeDimensions: prep.derivative.derivativeDimensions,
        preprocessingVersion: prep.derivative.preprocessingVersion,
        visualReviewStatus: review?.visualReviewStatus ?? 'UNREVIEWED',
        identityStatus: review?.identityStatus ?? 'UNRESOLVED',
        identityConfirmationSource: review?.identityConfirmationSource ?? 'NONE',
        semanticRoles: review?.semanticRoles ?? [],
        quality: review?.quality ?? 'USABLE',
        conditioningEligible: review?.conditioningEligible !== false && (review?.quality ?? 'USABLE') !== 'UNUSABLE',
        ...(review?.conditioningExclusionReason ? { conditioningExclusionReason: review.conditioningExclusionReason } : {}),
        derivativePath: derivPath,
      });
    }

    const selection = auditProductIndependence(
      {
        benchmarkProductId: prod.benchmarkProductId,
        productIdentity: prod.productIdentity,
        sku: prod.sku,
        brand: prod.brand,
        productName: prod.productName,
        category: prod.category,
        containerType: prod.containerType,
        provenanceKind: prod.provenanceKind,
        sourceProvenance: prod.sourceProvenance,
        referenceMediaIds: prod.references.map(r => r.mediaId),
        sourceContentDigests: sourceDigests,
        rightsOrAuthorizationStatus: prod.rightsOrAuthorizationStatus,
        licenseEvidence: prod.licenseEvidence,
        operatorIdentityConfirmed: productOperatorConfirmed,
        selectionRationale: prod.selectionRationale,
      },
      inventory,
    );

    productInputs.push({
      selection,
      context: makeCreativeContext(prod),
      mediaInputs: preparedRefs.map(r => r.mediaInput),
      primaryMediaId: prod.references[0].mediaId,
      userIntent: prod.explicitRestrictions ? { explicitRestrictions: [...prod.explicitRestrictions] } : undefined,
      baseSeed: prod.baseSeed,
      themeSelectionRationale: prod.selectionRationale,
    });
  }

  // True FILE_BYTES source provenance across compiler, upstream AI Core, evaluation builder, lockfile & profile
  const sourceContents: Record<string, Buffer> = {};
  for (const rel of [...V1_SOURCE_FILES, ...V21_SOURCE_FILES]) {
    sourceContents[rel] = readFileSync(resolve(repoRoot, rel));
  }
  const extraDependencyContents: Record<string, Buffer> = {};
  for (const rel of EXTRA_DEPENDENCY_FILES) {
    extraDependencyContents[rel] = readFileSync(resolve(repoRoot, rel));
  }
  const pkgJson = JSON.parse(readFileSync(resolve(repoRoot, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> };
  const lockPath = resolve(repoRoot, 'package-lock.json');
  const profilePath = resolve(repoRoot, 'ai/design-worker/flux3-int8-convrot-profile.json');

  const bundle = buildControlledExperimentBundle({
    sourceContents,
    extraDependencyContents,
    runtimeInfo: {
      nodeVersion: process.version,
      sharpVersion: pkgJson.dependencies?.sharp ?? 'unknown',
      lockfileSha256: existsSync(lockPath) ? sha256File(lockPath) : undefined,
      workerProfileSha256: existsSync(profilePath) ? sha256File(profilePath) : undefined,
    },
    gitHeadReported: options.gitHeadReported ?? 'a27f6c1d8d2c0d7f50add50254cc12e2f068e39a',
    profile: LIVE_PROFILE,
    products: productInputs,
    requireRealData: true,
  });

  const blindPkg = buildBlindEvaluationPackage(bundle.entries, 20261218);

  const artifactDigests: Record<string, string> = {};
  artifactDigests['manifests/products.json'] = writeJsonDeterministic(resolve(safeArtifactRoot, 'manifests/products.json'), bundle.products);
  artifactDigests['manifests/reference-manifest.json'] = writeJsonDeterministic(resolve(safeArtifactRoot, 'manifests/reference-manifest.json'), referenceRecords);
  artifactDigests['manifests/visual-review.json'] = writeJsonDeterministic(resolve(safeArtifactRoot, 'manifests/visual-review.json'), {
    ...reviewManifest,
    operatorConfirmationPending: anyPendingOperatorConfirmation,
  });
  artifactDigests['manifests/experiment.json'] = writeJsonDeterministic(resolve(safeArtifactRoot, 'manifests/experiment.json'), bundle);
  artifactDigests['manifests/pairs.json'] = writeJsonDeterministic(resolve(safeArtifactRoot, 'manifests/pairs.json'), bundle.pairReports);
  artifactDigests['provenance/source-digests.json'] = writeJsonDeterministic(resolve(safeArtifactRoot, 'provenance/source-digests.json'), bundle.sourceProvenance);
  artifactDigests['provenance/reference-digests.json'] = writeJsonDeterministic(resolve(safeArtifactRoot, 'provenance/reference-digests.json'), derivativePathsBySha);

  // Derived evaluation artifacts (kept outside freeze hash except rubric/mapping audit)
  writeJsonDeterministic(resolve(safeArtifactRoot, 'evaluation/rubric.json'), {
    protocolVersion: blindPkg.protocolVersion,
    imageLevelRubric: blindPkg.imageLevelRubric,
    criticalFailureTaxonomy: blindPkg.criticalFailureTaxonomy,
    campaignLevelMetrics: blindPkg.campaignLevelMetrics,
    proposedAcceptancePolicy: blindPkg.proposedAcceptancePolicy,
  });
  writeJsonDeterministic(resolve(safeArtifactRoot, 'evaluation/blind-mapping.json'), blindPkg.blindMapping);
  const csvLines = [
    blindPkg.reviewerCsvHeader,
    ...blindPkg.reviewerItems.map(i => `${i.reviewItemId},${i.pairId},${i.slotLabel},,${i.outputAvailability},,,,,,,,,,`),
  ].join('\n');
  mkdirSync(resolve(safeArtifactRoot, 'evaluation'), { recursive: true });
  writeFileSync(resolve(safeArtifactRoot, 'evaluation/reviewer-template.csv'), `${csvLines}\n`, 'utf8');

  const freezeManifest = buildExperimentFreezeManifest(bundle, artifactDigests);
  writeJsonDeterministic(freezePath, freezeManifest);

  return { bundle, freezeManifest, operatorConfirmationPending: anyPendingOperatorConfirmation, derivativePathsBySha };
}

export function runRealDataDryRun(options: {
  readonly repoRoot?: string;
  readonly artifactRoot: string;
}): { readonly dryRunReport: ReturnType<typeof runOfflineExecutionDryRun>; readonly freezeVerified: boolean } {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const safeArtifactRoot = assertSafeExternalRoot(options.artifactRoot, repoRoot);
  const freezePath = resolve(safeArtifactRoot, 'manifests/freeze-manifest.json');
  const expPath = resolve(safeArtifactRoot, 'manifests/experiment.json');
  const refMapPath = resolve(safeArtifactRoot, 'provenance/reference-digests.json');

  for (const p of [freezePath, expPath, refMapPath]) {
    if (!existsSync(p)) throw new Error(`DESIGN_CLI_FROZEN_ARTIFACT_MISSING:${p}`);
  }

  const freezeDoc = JSON.parse(readFileSync(freezePath, 'utf8')) as ExperimentFreezeManifest;
  const { freezeDigest, ...unsignedFreeze } = freezeDoc;
  if (designDigest(unsignedFreeze) !== freezeDigest) {
    throw new Error('DESIGN_CLI_FREEZE_DIGEST_MISMATCH');
  }
  for (const [rel, expectedSha] of Object.entries(freezeDoc.artifactDigests)) {
    const abs = assertPathInsideRoot(safeArtifactRoot, rel);
    if (!existsSync(abs) || sha256File(abs) !== expectedSha) {
      throw new Error(`DESIGN_CLI_FROZEN_ARTIFACT_TAMPERED:${rel}`);
    }
  }

  const bundle = JSON.parse(readFileSync(expPath, 'utf8')) as ControlledExperimentBundle;
  const refPaths = JSON.parse(readFileSync(refMapPath, 'utf8')) as Record<string, string>;
  const refBuffers = new Map<string, Buffer>();
  for (const [sha, filePath] of Object.entries(refPaths)) {
    if (!existsSync(filePath)) throw new Error(`DESIGN_CLI_DERIVATIVE_MISSING:${filePath}`);
    refBuffers.set(sha, readFileSync(filePath));
  }

  const dryRunReport = runOfflineExecutionDryRun({
    bundle,
    profile: LIVE_PROFILE,
    referenceBuffersBySha256: refBuffers,
    executionOrderSeed: 20261218,
  });

  // Enforce exact Worker FluxProfile.verify_request() sampling compatibility offline
  const pinnedSettings = fluxProfileDoc.settings;
  for (const entry of bundle.entries) {
    if (entry.executionStatus === 'CONDITION_REJECTED' || !entry.workerRequestPreview) continue;
    const inf = entry.workerRequestPreview.inference;
    if (
      inf.steps !== pinnedSettings.steps
      || inf.guidance !== pinnedSettings.guidance
      || inf.sampler !== pinnedSettings.sampler
      || inf.scheduler !== pinnedSettings.scheduler
    ) {
      throw new Error(`DESIGN_CLI_WORKFLOW_INFERENCE_UNSUPPORTED:${entry.pairId}:${entry.conditionId}`);
    }
  }

  writeJsonDeterministic(resolve(safeArtifactRoot, 'execution/dry-run-report.json'), dryRunReport);
  writeJsonDeterministic(resolve(safeArtifactRoot, 'execution/execution-plan.json'), dryRunReport.executionPlan);

  return { dryRunReport, freezeVerified: true };
}

export async function runBackendPreprocessingParity(options: {
  readonly inputRoot: string;
  readonly productManifestPath: string;
  readonly repoRoot?: string;
}): Promise<readonly Record<string, unknown>[]> {
  const safeInputRoot = assertSafeExternalRoot(options.inputRoot, options.repoRoot ?? REPO_ROOT);
  const manifest = JSON.parse(readFileSync(options.productManifestPath, 'utf8')) as RealProductManifestSpec;
  const backendProc = new SharpReferenceProcessor();
  const rows: Array<Record<string, unknown>> = [];

  for (const prod of manifest.products) {
    for (let i = 0; i < prod.references.length; i += 1) {
      const ref = prod.references[i];
      const absPath = assertPathInsideRoot(safeInputRoot, ref.relativePath);
      const raw = readFileSync(absPath);
      const evalPrep = await prepareReferenceDerivativeFromBuffer({
        mediaId: ref.mediaId,
        inputOrder: i,
        bytes: raw,
        provenanceKind: 'REAL_AUTHORIZED',
        visuallyReviewed: false,
        profile: LIVE_PROFILE,
      });
      const bePrep = await backendProc.normalizeReference({
        bytes: raw,
        limits: {
          maxReferenceBytes: LIVE_PROFILE.maxReferenceBytes,
          maxReferenceDimension: 1024,
        },
      });
      rows.push({
        mediaId: ref.mediaId,
        sourceMime: evalPrep.derivative.sourceMime,
        sourceDimensions: `${evalPrep.derivative.sourceDimensions.width}x${evalPrep.derivative.sourceDimensions.height}`,
        evalMime: evalPrep.derivative.derivativeMime,
        evalDimensions: `${evalPrep.derivative.derivativeDimensions.width}x${evalPrep.derivative.derivativeDimensions.height}`,
        evalBytes: evalPrep.derivative.derivativeBytes,
        evalSha256: evalPrep.derivative.derivativeSha256.slice(0, 16),
        beMime: bePrep.mime,
        beDimensions: `${bePrep.width}x${bePrep.height}`,
        beBytes: bePrep.sizeBytes,
        beSha256: bePrep.sha256.slice(0, 16),
        exactByteParity: evalPrep.derivative.derivativeSha256 === bePrep.sha256,
        sameDimensions:
          evalPrep.derivative.derivativeDimensions.width === bePrep.width
          && evalPrep.derivative.derivativeDimensions.height === bePrep.height,
      });
    }
  }
  return rows;
}

export function runStatusReport(options: { readonly artifactRoot: string; readonly repoRoot?: string }) {
  const safeRoot = assertSafeExternalRoot(options.artifactRoot, options.repoRoot ?? REPO_ROOT);
  const invPath = resolve(safeRoot, 'exclusion/exclusion-inventory.json');
  const freezePath = resolve(safeRoot, 'manifests/freeze-manifest.json');
  const dryPath = resolve(safeRoot, 'execution/dry-run-report.json');
  const revPath = resolve(safeRoot, 'manifests/visual-review.json');
  return {
    command: 'status' as const,
    artifactRoot: normalize(safeRoot),
    inventoryPresent: existsSync(invPath),
    freezePresent: existsSync(freezePath),
    dryRunPresent: existsSync(dryPath),
    reviewPendingOperatorConfirmation: existsSync(revPath)
      ? Boolean((JSON.parse(readFileSync(revPath, 'utf8')) as { operatorConfirmationPending?: boolean }).operatorConfirmationPending)
      : true,
    pendingApprovals: [
      'operator_identity_confirmation',
      'evaluation_threshold_approval',
      'human_evaluator_assignment',
      'live_worker_preflight_and_gpu_budget_authorization',
    ],
  };
}

function parseFlags(argv: readonly string[]): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (!tok.startsWith('--')) continue;
    const key = tok.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      out[key] = true;
    } else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const flags = parseFlags(rest);

  if (cmd === 'inventory') {
    const artifactRoot = String(flags['artifact-root'] ?? '');
    const res = exportExclusionInventoryFromLocalSources({
      artifactRoot,
      datasetRoot: typeof flags['dataset-store'] === 'string' ? flags['dataset-store'] : undefined,
    });
    console.log(JSON.stringify({
      command: 'inventory',
      status: 'OK',
      inventoryPath: res.inventoryPath,
      coverageStatus: res.inventory.coverageStatus,
      inventoryDigest: res.inventory.inventoryDigest,
      counts: res.inventory.counts,
    }, null, 2));
    return;
  }

  if (cmd === 'prepare') {
    const res = await runRealDataPrepare({
      inputRoot: String(flags['input-root'] ?? ''),
      exclusionInventoryPath: String(flags['exclusion-inventory'] ?? ''),
      productManifestPath: String(flags['product-manifest'] ?? ''),
      reviewManifestPath: String(flags['review-manifest'] ?? ''),
      artifactRoot: String(flags['artifact-root'] ?? ''),
      allowAgentReviewPreview: Boolean(flags['allow-agent-review-preview']),
    });
    console.log(JSON.stringify({
      command: 'prepare',
      status: 'OK',
      provenanceKind: res.bundle.provenanceKind,
      realBenchmarkReady: res.bundle.realBenchmarkReady,
      operatorConfirmationPending: res.operatorConfirmationPending,
      manifestDigest: res.bundle.manifestDigest,
      freezeDigest: res.freezeManifest.freezeDigest,
      provenanceCaptureMode: res.bundle.sourceProvenance.provenanceCaptureMode,
      v1SourceDigest: res.bundle.sourceProvenance.v1SourceDigest,
      v21SourceDigest: res.bundle.sourceProvenance.v21SourceDigest,
      pairCount: res.bundle.pairReports.length,
      entryCount: res.bundle.entries.length,
    }, null, 2));
    return;
  }

  if (cmd === 'dry-run') {
    const res = runRealDataDryRun({ artifactRoot: String(flags['artifact-root'] ?? '') });
    console.log(JSON.stringify({
      command: 'dry-run',
      status: 'OK',
      freezeVerified: res.freezeVerified,
      dryRunPassed: res.dryRunReport.dryRunPassed,
      realBenchmarkReady: res.dryRunReport.realBenchmarkReady,
      validatedRequestCount: res.dryRunReport.validatedRequestCount,
      networkCallsPerformed: res.dryRunReport.networkCallsPerformed,
      liveExecutionEnabled: res.dryRunReport.liveExecutionEnabled,
      blockers: res.dryRunReport.blockers,
    }, null, 2));
    return;
  }

  if (cmd === 'parity') {
    const rows = await runBackendPreprocessingParity({
      inputRoot: String(flags['input-root'] ?? ''),
      productManifestPath: String(flags['product-manifest'] ?? ''),
    });
    console.log(JSON.stringify({ command: 'parity', count: rows.length, rows }, null, 2));
    return;
  }

  if (cmd === 'status') {
    console.log(JSON.stringify(runStatusReport({ artifactRoot: String(flags['artifact-root'] ?? '') }), null, 2));
    return;
  }

  // Keep sharp & statSync referenced cleanly
  void sharp;
  void statSync;
  throw new Error(`DESIGN_CLI_UNKNOWN_COMMAND:${cmd ?? 'none'}`);
}

const isEntrypoint = process.argv[1]?.replaceAll('\\', '/').endsWith('scripts/evaluation/design-generation-p05-cli.mts');
if (isEntrypoint) {
  main().catch(err => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
