import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import sharp from 'sharp';
import {
  assertPathInsideRoot,
  assertSafeExternalRoot,
  exportExclusionInventoryFromLocalSources,
  runBackendPreprocessingParity,
  runRealDataDryRun,
  runRealDataPrepare,
  runStatusReport,
  type RealProductManifestSpec,
  type VisualReviewManifest,
} from './design-generation-p05-cli.mts';

function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function seedFixtureDataset(d2Root: string): void {
  const dbDir = resolve(d2Root, 'dataset_store/registry');
  mkdirSync(dbDir, { recursive: true });
  const db = new DatabaseSync(resolve(dbDir, 'dataset_registry.sqlite'));
  try {
    db.exec(`
      CREATE TABLE products (sku_id TEXT, product_family_id TEXT, brand TEXT, product_name TEXT);
      CREATE TABLE assets (content_sha256 TEXT, asset_type TEXT, training_approved INTEGER);
      CREATE TABLE duplicate_candidates (content_hash_a TEXT, content_hash_b TEXT);
      CREATE TABLE pairs (sku_id TEXT);
      CREATE TABLE gold_labels (row_id TEXT, secret_label TEXT);
      INSERT INTO products VALUES ('sku_dev_1', 'fam_dev_1', 'DevLab', 'Hidden Serum');
      INSERT INTO assets VALUES ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'source', 0);
      INSERT INTO assets VALUES ('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'target', 1);
      INSERT INTO duplicate_candidates VALUES ('cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd');
      INSERT INTO pairs VALUES ('sku_dev_1');
      INSERT INTO gold_labels VALUES ('row_1', 'DO_NOT_READ_GOLD_SECRET');
    `);
  } finally {
    db.close();
  }

  const codexDir = resolve(d2Root, 'codex_acquisition_v1');
  mkdirSync(resolve(codexDir, 'manifests'), { recursive: true });
  mkdirSync(resolve(codexDir, 'products/sku_dev_2'), { recursive: true });
  writeFileSync(
    resolve(codexDir, 'manifests/assets.jsonl'),
    `${JSON.stringify({ sku_id: 'sku_dev_2', product_family_id: 'fam_dev_2', asset_type: 'source', sha256: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' })}\n`,
  );
  writeFileSync(
    resolve(codexDir, 'products/sku_dev_2/product_metadata.json'),
    JSON.stringify({ sku_id: 'sku_dev_2', product_family_id: 'fam_dev_2', brand: 'CodexBrand', product_name: 'Unapproved Cream' }),
  );
}

async function seedRealInputs(inputRoot: string, operatorConfirmed: boolean): Promise<{
  readonly productManifestPath: string;
  readonly reviewManifestPath: string;
}> {
  const imgDir = resolve(inputRoot, 'imgs');
  mkdirSync(imgDir, { recursive: true });
  const files = ['p1.jpg', 'p2.jpg', 'p3.jpg'];
  for (let i = 0; i < files.length; i += 1) {
    const buf = await sharp({
      create: { width: 900 + i * 10, height: 1200 + i * 10, channels: 3, background: { r: 180 + i * 10, g: 200, b: 220 } },
    }).jpeg({ quality: 90 }).toBuffer();
    writeFileSync(resolve(imgDir, files[i]), buf);
  }

  const prodSpec: RealProductManifestSpec = {
    products: [
      {
        benchmarkProductId: 'P01_SERUM',
        productIdentity: 'PureLab Hydration Drops 30mL',
        sku: 'ean-cli-001',
        brand: 'PureLab',
        productName: 'Hydration Drops',
        category: 'Skincare',
        containerType: 'glass dropper bottle',
        themeId: 'clinical-science',
        requestedRoles: ['hero', 'lifestyle', 'artistic'],
        baseSeed: 20261201,
        explicitRestrictions: ['no water droplets'],
        provenanceKind: 'REAL_AUTHORIZED',
        sourceProvenance: 'CC BY-SA 3.0 fixture',
        rightsOrAuthorizationStatus: 'EXPLICIT_LICENSE_AUTHORIZED',
        licenseEvidence: 'CC BY-SA 3.0 explicit license evidence',
        selectionRationale: 'Serum CLI test',
        references: [{
          mediaId: 'p01_ref_1',
          relativePath: 'imgs/p1.jpg',
          sourcePageUrl: 'https://example.org/p1',
          originalImageUrl: 'https://example.org/p1.jpg',
          acquisitionMethod: 'TEST',
          sourceProvider: 'Test',
        }],
      },
      {
        benchmarkProductId: 'P02_SUNSCREEN',
        productIdentity: 'SolarShield Milk SPF 50',
        sku: 'ean-cli-002',
        brand: 'SolarShield',
        productName: 'Milk SPF 50',
        category: 'Skincare',
        containerType: 'squeeze tube',
        themeId: 'optical-art',
        requestedRoles: ['hero', 'lifestyle', 'artistic'],
        baseSeed: 20261211,
        provenanceKind: 'REAL_AUTHORIZED',
        sourceProvenance: 'CC BY-SA 3.0 fixture',
        rightsOrAuthorizationStatus: 'EXPLICIT_LICENSE_AUTHORIZED',
        licenseEvidence: 'CC BY-SA 3.0 explicit license evidence',
        selectionRationale: 'Sunscreen CLI test',
        references: [{
          mediaId: 'p02_ref_1',
          relativePath: 'imgs/p2.jpg',
          sourcePageUrl: 'https://example.org/p2',
          originalImageUrl: 'https://example.org/p2.jpg',
          acquisitionMethod: 'TEST',
          sourceProvider: 'Test',
        }],
      },
      {
        benchmarkProductId: 'P03_MOISTURIZER',
        productIdentity: 'VelvetTin Barrier Cream 150mL',
        sku: 'ean-cli-003',
        brand: 'VelvetTin',
        productName: 'Barrier Cream',
        category: 'Skincare',
        containerType: 'round metal cream tin',
        themeId: 'sculptural-luxury',
        requestedRoles: ['hero', 'lifestyle', 'artistic'],
        baseSeed: 20261221,
        provenanceKind: 'REAL_AUTHORIZED',
        sourceProvenance: 'CC BY-SA 3.0 fixture',
        rightsOrAuthorizationStatus: 'EXPLICIT_LICENSE_AUTHORIZED',
        licenseEvidence: 'CC BY-SA 3.0 explicit license evidence',
        selectionRationale: 'Moisturizer CLI test',
        references: [{
          mediaId: 'p03_ref_1',
          relativePath: 'imgs/p3.jpg',
          sourcePageUrl: 'https://example.org/p3',
          originalImageUrl: 'https://example.org/p3.jpg',
          acquisitionMethod: 'TEST',
          sourceProvider: 'Test',
        }],
      },
    ],
  };

  const reviewSpec: VisualReviewManifest = {
    reviewVersion: 'test.v1',
    operatorConfirmed,
    reviews: {
      p01_ref_1: {
        visualReviewStatus: operatorConfirmed ? 'OPERATOR_CONFIRMED' : 'VISUALLY_REVIEWED_BY_AGENT',
        identityStatus: 'MATCH',
        identityConfirmationSource: operatorConfirmed ? 'OPERATOR' : 'AGENT_VISUAL_INSPECTION_PENDING_OPERATOR',
        semanticRoles: ['FRONT'],
        quality: 'USABLE',
      },
      p02_ref_1: {
        visualReviewStatus: operatorConfirmed ? 'OPERATOR_CONFIRMED' : 'VISUALLY_REVIEWED_BY_AGENT',
        identityStatus: 'MATCH',
        identityConfirmationSource: operatorConfirmed ? 'OPERATOR' : 'AGENT_VISUAL_INSPECTION_PENDING_OPERATOR',
        semanticRoles: ['FRONT'],
        quality: 'USABLE',
      },
      p03_ref_1: {
        visualReviewStatus: operatorConfirmed ? 'OPERATOR_CONFIRMED' : 'VISUALLY_REVIEWED_BY_AGENT',
        identityStatus: 'MATCH',
        identityConfirmationSource: operatorConfirmed ? 'OPERATOR' : 'AGENT_VISUAL_INSPECTION_PENDING_OPERATOR',
        semanticRoles: ['FRONT'],
        quality: 'USABLE',
      },
    },
  };

  const productManifestPath = resolve(inputRoot, 'products.json');
  const reviewManifestPath = resolve(inputRoot, 'review.json');
  writeFileSync(productManifestPath, JSON.stringify(prodSpec, null, 2));
  writeFileSync(reviewManifestPath, JSON.stringify(reviewSpec, null, 2));
  return { productManifestPath, reviewManifestPath };
}

test('DG-G2-INV-01 & DG-G2-INV-06: exports deterministic exclusion inventory from SQLite/JSONL without reading gold_labels', () => {
  const work = makeTempDir('recut-g2-inv-');
  try {
    const d2Root = resolve(work, 'd2');
    const artifactRoot = resolve(work, 'out');
    seedFixtureDataset(d2Root);
    const r1 = exportExclusionInventoryFromLocalSources({ datasetRoot: d2Root, artifactRoot });
    const r2 = exportExclusionInventoryFromLocalSources({ datasetRoot: d2Root, artifactRoot });
    assert.equal(r1.inventory.inventoryDigest, r2.inventory.inventoryDigest);
    assert.equal(r1.inventory.coverageStatus, 'COMPLETE_FOR_DECLARED_SCOPE');
    assert.ok(r1.inventory.developmentSkus?.includes('sku_dev_1'));
    assert.ok(r1.inventory.developmentSkus?.includes('sku_dev_2'));
    assert.ok(r1.inventory.historicalTuningBrands.includes('Good Molecules'));
    // DG-G2-INV-06: gold_labels table content must NEVER appear in exported JSON
    const serialized = readFileSync(r1.inventoryPath, 'utf8');
    assert.equal(serialized.includes('DO_NOT_READ_GOLD_SECRET'), false);
    assert.equal(r1.inventory.counts.humanGoldIdentifiers, 0);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test('DG-G2-REF-07: parity command compares evaluation derivative vs backend SharpReferenceProcessor deterministically', async () => {
  const work = makeTempDir('recut-g2-parity-');
  try {
    const { productManifestPath } = await seedRealInputs(work, true);
    const rows = await runBackendPreprocessingParity({ inputRoot: work, productManifestPath });
    assert.equal(rows.length, 3);
    assert.ok(rows.every(r => r.sameDimensions === true));
    assert.ok(rows.every(r => r.evalMime === 'image/png' && r.beMime === 'image/jpeg'));
    assert.ok(rows.every(r => r.exactByteParity === false));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test('DG-G2-CLI-01, DG-G2-CLI-05, DG-G2-CLI-06, DG-G2-CLI-07: full inventory -> prepare -> dry-run -> tamper detection -> status lifecycle', async () => {
  const work = makeTempDir('recut-g2-e2e-');
  try {
    const d2Root = resolve(work, 'd2');
    const inputRoot = resolve(work, 'inputs');
    const artifactRoot = resolve(work, 'artifacts');
    seedFixtureDataset(d2Root);
    const { inventoryPath } = exportExclusionInventoryFromLocalSources({ datasetRoot: d2Root, artifactRoot });
    const { productManifestPath, reviewManifestPath } = await seedRealInputs(inputRoot, false);

    // DG-G2-CLI-05: prepare writes FILE_BYTES provenance and freeze manifest
    const prep = await runRealDataPrepare({
      inputRoot,
      exclusionInventoryPath: inventoryPath,
      productManifestPath,
      reviewManifestPath,
      artifactRoot,
      allowAgentReviewPreview: true,
    });
    assert.equal(prep.bundle.provenanceKind, 'REAL_PENDING_OPERATOR_CONFIRMATION');
    assert.equal(prep.bundle.realBenchmarkReady, false);
    assert.equal(prep.operatorConfirmationPending, true);
    assert.equal(prep.bundle.sourceProvenance.provenanceCaptureMode, 'FILE_BYTES');
    assert.ok(prep.bundle.sourceProvenance.extraDependencyDigests);
    assert.ok(prep.bundle.sourceProvenance.runtimeInfo?.lockfileSha256);

    // DG-G2-CLI-03: prepare refuses overwriting existing frozen manifest
    await assert.rejects(
      () => runRealDataPrepare({
        inputRoot,
        exclusionInventoryPath: inventoryPath,
        productManifestPath,
        reviewManifestPath,
        artifactRoot,
        allowAgentReviewPreview: true,
      }),
      /DESIGN_CLI_FROZEN_ARTIFACT_EXISTS/,
    );

    // Verify reviewer-template.csv has exact 15-column alignment (8 image metrics + metadata + failures + notes)
    const csvLines = readFileSync(resolve(artifactRoot, 'evaluation/reviewer-template.csv'), 'utf8')
      .trim()
      .split(/\r?\n/);
    assert.equal(csvLines[0].split(',').length, 15);
    assert.ok(csvLines.slice(1).every(line => line.split(',').length === 15));

    // DG-G2-CLI-06: dry-run verifies freeze hashes with 0 network calls
    const dry = runRealDataDryRun({ artifactRoot });
    assert.equal(dry.freezeVerified, true);
    assert.equal(dry.dryRunReport.dryRunPassed, true);
    assert.equal(dry.dryRunReport.networkCallsPerformed, 0);

    // DG-G2-CLI-07: status reports pending approvals accurately
    const status = runStatusReport({ artifactRoot });
    assert.equal(status.inventoryPresent, true);
    assert.equal(status.freezePresent, true);
    assert.equal(status.dryRunPresent, true);
    assert.equal(status.reviewPendingOperatorConfirmation, true);
    assert.ok(status.pendingApprovals.includes('operator_identity_confirmation'));

    // DG-G2-CLI-06 tamper detection: modifying frozen pairs.json triggers DESIGN_CLI_FREEZE_TAMPERED
    writeFileSync(resolve(artifactRoot, 'manifests/pairs.json'), '[]\n');
    assert.throws(
      () => runRealDataDryRun({ artifactRoot }),
      /DESIGN_CLI_FROZEN_ARTIFACT_TAMPERED/,
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test('DG-G2-CLI-02: prepare rejects synthetic products with zero silent fallback', async () => {
  const work = makeTempDir('recut-g2-synth-');
  try {
    const d2Root = resolve(work, 'd2');
    const inputRoot = resolve(work, 'inputs');
    const artifactRoot = resolve(work, 'artifacts');
    seedFixtureDataset(d2Root);
    const { inventoryPath } = exportExclusionInventoryFromLocalSources({ datasetRoot: d2Root, artifactRoot });
    const { productManifestPath, reviewManifestPath } = await seedRealInputs(inputRoot, true);
    const spec = JSON.parse(readFileSync(productManifestPath, 'utf8')) as { products: Array<Record<string, unknown>> };
    spec.products[0].provenanceKind = 'SYNTHETIC';
    writeFileSync(productManifestPath, JSON.stringify(spec, null, 2));

    await assert.rejects(
      () => runRealDataPrepare({
        inputRoot,
        exclusionInventoryPath: inventoryPath,
        productManifestPath,
        reviewManifestPath,
        artifactRoot,
      }),
      /DESIGN_CLI_SYNTHETIC_FORBIDDEN_IN_REAL_MODE/,
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test('DG-G2-CLI-04: rejects path traversal, prohibited .recut-data path, and repository-internal roots', () => {
  const fakeRepo = resolve('C:/fake-repo');
  assert.throws(() => assertSafeExternalRoot('C:/temp/../etc', fakeRepo), /DESIGN_CLI_PATH_TRAVERSAL/);
  assert.throws(() => assertSafeExternalRoot('C:/temp/.recut-data/p05', fakeRepo), /DESIGN_CLI_PROHIBITED_PATH/);
  assert.throws(() => assertSafeExternalRoot('C:/fake-repo/out', fakeRepo), /DESIGN_CLI_PROHIBITED_REPO_ARTIFACT_ROOT/);
  assert.throws(() => assertPathInsideRoot('C:/temp/inputs', '../secrets.txt'), /DESIGN_CLI_PATH_TRAVERSAL/);
});

test('DG-G2-F01-01: confirmedContainerDescription avoids cream-pot fallback and conditioningEligible=false excludes variant while preserving ledger coverage', async () => {
  const work = makeTempDir('recut-g2-f01-');
  try {
    const d2Root = resolve(work, 'd2');
    const inputRoot = resolve(work, 'inputs');
    const artifactRoot = resolve(work, 'artifacts');
    seedFixtureDataset(d2Root);
    const { inventoryPath } = exportExclusionInventoryFromLocalSources({ datasetRoot: d2Root, artifactRoot });
    const { productManifestPath, reviewManifestPath } = await seedRealInputs(inputRoot, true);

    // Add confirmedContainerDescription to P03 and a second excluded locale variant to P02
    const extraBuf = await sharp({
      create: { width: 880, height: 1180, channels: 3, background: { r: 210, g: 190, b: 170 } },
    }).jpeg({ quality: 90 }).toBuffer();
    writeFileSync(resolve(inputRoot, 'imgs/p2_alt.jpg'), extraBuf);

    const prodSpec = JSON.parse(readFileSync(productManifestPath, 'utf8')) as RealProductManifestSpec;
    const updatedProds = prodSpec.products.map(p => {
      if (p.benchmarkProductId === 'P02_SUNSCREEN') {
        return {
          ...p,
          references: [
            ...p.references,
            {
              mediaId: 'p02_ref_locale_excluded',
              relativePath: 'imgs/p2_alt.jpg',
              sourcePageUrl: 'https://example.org/p2_alt',
              originalImageUrl: 'https://example.org/p2_alt.jpg',
              acquisitionMethod: 'TEST',
              sourceProvider: 'Test',
            },
          ],
        };
      }
      if (p.benchmarkProductId === 'P03_MOISTURIZER') {
        return { ...p, confirmedContainerDescription: 'Flat round blue aluminum tin' };
      }
      return p;
    });
    writeFileSync(productManifestPath, JSON.stringify({ products: updatedProds }, null, 2));

    const revSpec = JSON.parse(readFileSync(reviewManifestPath, 'utf8')) as VisualReviewManifest;
    writeFileSync(reviewManifestPath, JSON.stringify({
      ...revSpec,
      reviews: {
        ...revSpec.reviews,
        p02_ref_locale_excluded: {
          visualReviewStatus: 'OPERATOR_CONFIRMED',
          identityStatus: 'MATCH',
          identityConfirmationSource: 'OPERATOR',
          semanticRoles: ['ALTERNATE'],
          quality: 'USABLE',
          conditioningEligible: false,
          conditioningExclusionReason: 'Incompatible DE/FR label variant vs primary EN front.',
        },
      },
    }, null, 2));

    const prep = await runRealDataPrepare({
      inputRoot,
      exclusionInventoryPath: inventoryPath,
      productManifestPath,
      reviewManifestPath,
      artifactRoot,
    });

    assert.equal(prep.bundle.provenanceKind, 'REAL_HELD_OUT');
    assert.equal(prep.bundle.realBenchmarkReady, true);

    const p03Entries = prep.bundle.entries.filter(e => e.benchmarkProductId === 'P03_MOISTURIZER');
    assert.ok(p03Entries.length === 6);
    for (const e of p03Entries) {
      assert.ok((e.promptText ?? '').includes('Flat round blue aluminum tin'));
      assert.equal((e.promptText ?? '').toLowerCase().includes('cream pot'), false);
      assert.equal((e.promptText ?? '').toLowerCase().includes('jar proportions'), false);
    }

    const p02Entries = prep.bundle.entries.filter(e => e.benchmarkProductId === 'P02_SUNSCREEN');
    assert.ok(p02Entries.every(e => e.referenceOrder.length === 1 && e.referenceOrder[0].includes('p02_ref_1')));
    const refManifest = JSON.parse(readFileSync(resolve(artifactRoot, 'manifests/reference-manifest.json'), 'utf8')) as Array<{ mediaId: string; conditioningEligible: boolean }>;
    const excl = refManifest.find(r => r.mediaId === 'p02_ref_locale_excluded');
    assert.ok(excl);
    assert.equal(excl.conditioningEligible, false);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
