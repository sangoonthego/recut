import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import {
  computeReferenceQualityScores,
  hammingDistance64,
  REFERENCE_SELECTION_ALGORITHM_VERSION,
  selectProductUnderstandingReferences,
  SharpDesignReferenceAssessor,
  type ReferenceCandidateInput,
  type ReferenceImageQualityFeatures,
} from '../server/src/modules/design-generation';

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Generates deterministic synthetic beauty-product-like test images with controlled geometry,
 * sharpness, lighting (dark artistic / white studio / neutral), and distinct structural layouts.
 */
async function makeProductImage(options: {
  readonly width?: number;
  readonly height?: number;
  readonly background: string;
  readonly variant: 'bottle-front' | 'packaging-box' | 'dropper-macro' | 'diagonal-flatlay' | 'arch-pedestal' | 'grid-detail' | 'bottle-twin-A' | 'bottle-twin-B' | 'left-split' | 'right-split';
  readonly blurSigma?: number;
  readonly format?: 'png' | 'jpeg';
  readonly jpegQuality?: number;
}): Promise<Uint8Array> {
  const w = options.width ?? 768;
  const h = options.height ?? 768;
  let body = '';
  switch (options.variant) {
    case 'bottle-front':
      body = `
        <rect x="${w * 0.34}" y="${h * 0.28}" width="${w * 0.32}" height="${h * 0.56}" rx="28" fill="#8b4513" stroke="#221105" stroke-width="6"/>
        <rect x="${w * 0.42}" y="${h * 0.12}" width="${w * 0.16}" height="${h * 0.16}" rx="12" fill="#f5f5f5" stroke="#333" stroke-width="4"/>
        <rect x="${w * 0.36}" y="${h * 0.40}" width="${w * 0.28}" height="${h * 0.30}" fill="#f7e23b"/>
        <rect x="${w * 0.39}" y="${h * 0.45}" width="${w * 0.22}" height="${h * 0.04}" fill="#1a1a1a"/>
        <rect x="${w * 0.39}" y="${h * 0.53}" width="${w * 0.18}" height="${h * 0.03}" fill="#1d4ed8"/>
        <rect x="${w * 0.39}" y="${h * 0.60}" width="${w * 0.20}" height="${h * 0.03}" fill="#be185d"/>
      `;
      break;
    case 'packaging-box':
      body = `
        <rect x="${w * 0.14}" y="${h * 0.16}" width="${w * 0.34}" height="${h * 0.70}" fill="#facc15" stroke="#111" stroke-width="5"/>
        <rect x="${w * 0.56}" y="${h * 0.34}" width="${w * 0.28}" height="${h * 0.52}" rx="20" fill="#7c2d12" stroke="#111" stroke-width="5"/>
        <circle cx="${w * 0.31}" cy="${h * 0.34}" r="${w * 0.08}" fill="#111"/>
        <rect x="${w * 0.18}" y="${h * 0.50}" width="${w * 0.26}" height="${h * 0.05}" fill="#111"/>
        <rect x="${w * 0.18}" y="${h * 0.60}" width="${w * 0.22}" height="${h * 0.18}" fill="#ef4444"/>
      `;
      break;
    case 'dropper-macro':
      body = `
        <circle cx="${w * 0.5}" cy="${h * 0.5}" r="${w * 0.38}" fill="#e2c799" stroke="#222" stroke-width="6"/>
        <polygon points="${w * 0.15},${h * 0.15} ${w * 0.85},${h * 0.72} ${w * 0.72},${h * 0.85} ${w * 0.10},${h * 0.28}" fill="#ffffff" stroke="#111" stroke-width="6"/>
        <circle cx="${w * 0.68}" cy="${h * 0.30}" r="${w * 0.11}" fill="#d97706" stroke="#111" stroke-width="4"/>
        <circle cx="${w * 0.30}" cy="${h * 0.70}" r="${w * 0.09}" fill="#fbbf24" stroke="#111" stroke-width="4"/>
      `;
      break;
    case 'diagonal-flatlay':
      body = `
        <polygon points="0,0 ${w},0 0,${h}" fill="#262626"/>
        <rect x="${w * 0.22}" y="${h * 0.24}" width="${w * 0.56}" height="${h * 0.18}" fill="#fde047" stroke="#000" stroke-width="5"/>
        <rect x="${w * 0.28}" y="${h * 0.56}" width="${w * 0.44}" height="${h * 0.20}" rx="20" fill="#f97316" stroke="#000" stroke-width="5"/>
      `;
      break;
    case 'arch-pedestal':
      body = `
        <rect x="0" y="${h * 0.62}" width="${w}" height="${h * 0.38}" fill="#334155"/>
        <circle cx="${w * 0.5}" cy="${h * 0.32}" r="${w * 0.24}" fill="#f8fafc" stroke="#0f172a" stroke-width="6"/>
        <rect x="${w * 0.40}" y="${h * 0.40}" width="${w * 0.20}" height="${h * 0.35}" fill="#b45309" stroke="#000" stroke-width="5"/>
      `;
      break;
    case 'grid-detail':
      body = `
        <rect x="${w * 0.08}" y="${h * 0.08}" width="${w * 0.38}" height="${h * 0.38}" fill="#111827"/>
        <rect x="${w * 0.54}" y="${h * 0.54}" width="${w * 0.38}" height="${h * 0.38}" fill="#111827"/>
        <circle cx="${w * 0.73}" cy="${h * 0.27}" r="${w * 0.14}" fill="#ec4899" stroke="#000" stroke-width="5"/>
        <circle cx="${w * 0.27}" cy="${h * 0.73}" r="${w * 0.14}" fill="#eab308" stroke="#000" stroke-width="5"/>
      `;
      break;
    case 'bottle-twin-A':
    case 'bottle-twin-B':
      body = `
        <rect x="${w * 0.34}" y="${h * 0.28}" width="${w * 0.32}" height="${h * 0.56}" rx="28" fill="#8b4513" stroke="#221105" stroke-width="6"/>
        <rect x="${w * 0.42}" y="${h * 0.12}" width="${w * 0.16}" height="${h * 0.16}" rx="12" fill="#f5f5f5" stroke="#333" stroke-width="4"/>
        <rect x="${w * 0.36}" y="${h * 0.40}" width="${w * 0.28}" height="${h * 0.30}" fill="#f7e23b"/>
        <rect x="${w * 0.39}" y="${h * 0.45}" width="${w * 0.22}" height="${h * 0.04}" fill="#1a1a1a"/>
        ${options.variant === 'bottle-twin-B' ? `<circle cx="${w * 0.12}" cy="${h * 0.12}" r="4" fill="#d4d4d4"/>` : ''}
      `;
      break;
    case 'left-split':
      body = `
        <rect x="0" y="0" width="${w * 0.48}" height="${h}" fill="#0f172a"/>
        <rect x="${w * 0.12}" y="${h * 0.22}" width="${w * 0.24}" height="${h * 0.54}" fill="#fef08a" stroke="#fff" stroke-width="5"/>
        <circle cx="${w * 0.74}" cy="${h * 0.5}" r="${w * 0.16}" fill="#92400e" stroke="#111" stroke-width="5"/>
      `;
      break;
    case 'right-split':
      body = `
        <rect x="${w * 0.52}" y="0" width="${w * 0.48}" height="${h}" fill="#0f172a"/>
        <rect x="${w * 0.64}" y="${h * 0.22}" width="${w * 0.24}" height="${h * 0.54}" fill="#fef08a" stroke="#fff" stroke-width="5"/>
        <circle cx="${w * 0.26}" cy="${h * 0.5}" r="${w * 0.16}" fill="#92400e" stroke="#111" stroke-width="5"/>
      `;
      break;
  }

  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <rect width="100%" height="100%" fill="${options.background}"/>
      ${body}
    </svg>`,
  );
  let pipeline = sharp(svg);
  if (options.blurSigma && options.blurSigma > 0) {
    pipeline = pipeline.blur(options.blurSigma);
  }
  const buf = options.format === 'jpeg'
    ? await pipeline.jpeg({ quality: options.jpegQuality ?? 90 }).toBuffer()
    : await pipeline.png().toBuffer();
  return new Uint8Array(buf);
}

async function assessToCandidate(
  assessor: SharpDesignReferenceAssessor,
  mediaId: string,
  ordinal: number,
  bytes: Uint8Array,
  options: { readonly isPrimary?: boolean; readonly mimeType?: string; readonly sourceSha256?: string } = {},
): Promise<ReferenceCandidateInput> {
  const sha = options.sourceSha256 ?? sha256Hex(bytes);
  const assessed = await assessor.assessReference({
    mediaId,
    sourceSha256: sha,
    derivativeSha256: sha,
    mimeType: options.mimeType ?? 'image/png',
    bytes,
  });
  return {
    mediaId,
    ordinal,
    sourceSha256: sha,
    derivativeSha256: sha,
    isPrimary: options.isPrimary ?? false,
    status: assessed.status,
    features: assessed.features,
    errorDetail: assessed.errorDetail,
  };
}

describe('RECUT-DG-STEP1-LIGHTWEIGHT-REFERENCE-SELECTION-01 — Reference Selection (RS-01..RS-18)', () => {
  it('RS-01: selects one image when one valid image is uploaded', async () => {
    const assessor = new SharpDesignReferenceAssessor();
    const img = await makeProductImage({ background: '#e5e7eb', variant: 'bottle-front' });
    const c1 = await assessToCandidate(assessor, 'med-1', 1, img, { isPrimary: true });
    const result = selectProductUnderstandingReferences([c1]);

    assert.equal(result.algorithmVersion, REFERENCE_SELECTION_ALGORITHM_VERSION);
    assert.equal(result.submittedReferenceCount, 1);
    assert.equal(result.eligibleReferenceCount, 1);
    assert.deepEqual(result.selectedMediaIds, ['med-1']);
    assert.equal(result.candidates[0]?.selectionReason, 'PRIMARY_DESIGNATION');
  });

  it('RS-02: selects at most two images for two suitable distinct images', async () => {
    const assessor = new SharpDesignReferenceAssessor();
    const c1 = await assessToCandidate(assessor, 'med-1', 1, await makeProductImage({ background: '#f3f4f6', variant: 'bottle-front' }), { isPrimary: true });
    const c2 = await assessToCandidate(assessor, 'med-2', 2, await makeProductImage({ background: '#fef3c7', variant: 'packaging-box' }));
    const result = selectProductUnderstandingReferences([c1, c2]);

    assert.equal(result.selectedMediaIds.length, 2);
    assert.deepEqual(result.selectedMediaIds, ['med-1', 'med-2']);
    assert.equal(result.candidates[1]?.selectionReason, 'COMPLEMENTARY_REPRESENTATIVE');
  });

  it('RS-03 & RS-04: selects at most two representative images from 5 and 10 valid references', async () => {
    const assessor = new SharpDesignReferenceAssessor();
    const variants = [
      'bottle-front', 'packaging-box', 'dropper-macro', 'diagonal-flatlay', 'arch-pedestal',
      'grid-detail', 'left-split', 'right-split', 'bottle-front', 'packaging-box',
    ] as const;
    const bgs = ['#f8fafc', '#fef9c3', '#e2e8f0', '#fee2e2', '#dcfce7', '#e0f2fe', '#fce7f3', '#ede9fe', '#ffedd5', '#f1f5f9'];

    const tenCandidates = await Promise.all(
      variants.map(async (variant, idx) =>
        assessToCandidate(
          assessor,
          `med-${String(idx + 1).padStart(2, '0')}`,
          idx + 1,
          await makeProductImage({ background: bgs[idx]!, variant }),
          { isPrimary: idx === 0 },
        ),
      ),
    );

    const fiveResult = selectProductUnderstandingReferences(tenCandidates.slice(0, 5));
    assert.equal(fiveResult.submittedReferenceCount, 5);
    assert.equal(fiveResult.eligibleReferenceCount, 5);
    assert.equal(fiveResult.selectedMediaIds.length, 2);
    assert.equal(fiveResult.selectedMediaIds[0], 'med-01');

    const tenResult = selectProductUnderstandingReferences(tenCandidates);
    assert.equal(tenResult.submittedReferenceCount, 10);
    assert.equal(tenResult.eligibleReferenceCount, 10);
    assert.equal(tenResult.selectedMediaIds.length, 2);
    assert.equal(tenResult.selectedMediaIds[0], 'med-01');
  });

  it('RS-05: detects exact duplicates by SHA-256 and avoids redundant selection', async () => {
    const assessor = new SharpDesignReferenceAssessor();
    const sameBytes = await makeProductImage({ background: '#f3f4f6', variant: 'bottle-front' });
    const otherBytes = await makeProductImage({ background: '#fef3c7', variant: 'dropper-macro' });
    const c1 = await assessToCandidate(assessor, 'med-1', 1, sameBytes, { isPrimary: true });
    const c2 = await assessToCandidate(assessor, 'med-2', 2, sameBytes);
    const c3 = await assessToCandidate(assessor, 'med-3', 3, otherBytes);

    const result = selectProductUnderstandingReferences([c1, c2, c3]);
    assert.deepEqual(result.selectedMediaIds, ['med-1', 'med-3']);
    const dup = result.candidates.find((c) => c.mediaId === 'med-2');
    assert.equal(dup?.selected, false);
    assert.equal(dup?.exclusionReason, 'EXACT_DUPLICATE');
    assert.equal(dup?.duplicateOfMediaId, 'med-1');
  });

  it('RS-06: detects near duplicates via pHash Hamming distance and prefers nonredundant complementary candidate', async () => {
    const assessor = new SharpDesignReferenceAssessor();
    const twinA = await makeProductImage({ background: '#f3f4f6', variant: 'bottle-twin-A', format: 'jpeg', jpegQuality: 92 });
    const twinB = await makeProductImage({ background: '#f3f4f6', variant: 'bottle-twin-B', format: 'jpeg', jpegQuality: 78 });
    const distinct = await makeProductImage({ background: '#fef3c7', variant: 'dropper-macro', format: 'jpeg', jpegQuality: 90 });

    const c1 = await assessToCandidate(assessor, 'med-a', 1, twinA, { isPrimary: true, mimeType: 'image/jpeg' });
    const c2 = await assessToCandidate(assessor, 'med-b', 2, twinB, { mimeType: 'image/jpeg' });
    const c3 = await assessToCandidate(assessor, 'med-c', 3, distinct, { mimeType: 'image/jpeg' });

    assert.notEqual(c1.sourceSha256, c2.sourceSha256);
    assert.ok(hammingDistance64(c1.features!.pHash64, c2.features!.pHash64) <= 8);

    const result = selectProductUnderstandingReferences([c1, c2, c3]);
    assert.deepEqual(result.selectedMediaIds, ['med-a', 'med-c']);
    assert.equal(result.candidates.find((c) => c.mediaId === 'med-b')?.exclusionReason, 'NEAR_DUPLICATE');
  });

  it('RS-07: selects only one representative when all references are exact or near duplicates', async () => {
    const assessor = new SharpDesignReferenceAssessor();
    const twinA = await makeProductImage({ background: '#f3f4f6', variant: 'bottle-twin-A', format: 'jpeg', jpegQuality: 95 });
    const twinB = await makeProductImage({ background: '#f3f4f6', variant: 'bottle-twin-B', format: 'jpeg', jpegQuality: 75 });

    const c1 = await assessToCandidate(assessor, 'med-1', 1, twinA, { mimeType: 'image/jpeg' });
    const c2 = await assessToCandidate(assessor, 'med-2', 2, twinA, { mimeType: 'image/jpeg' });
    const c3 = await assessToCandidate(assessor, 'med-3', 3, twinB, { mimeType: 'image/jpeg' });

    const result = selectProductUnderstandingReferences([c1, c2, c3]);
    assert.equal(result.selectedMediaIds.length, 1);
    const excluded = result.candidates.filter((c) => !c.selected).map((c) => c.exclusionReason).sort();
    assert.deepEqual(excluded, ['EXACT_DUPLICATE', 'NEAR_DUPLICATE']);
  });

  it('RS-08: prefers sharp high-resolution candidates over blurry low-quality images', async () => {
    const assessor = new SharpDesignReferenceAssessor();
    const sharpImg1 = await makeProductImage({ background: '#f3f4f6', variant: 'bottle-front', width: 768, height: 768 });
    const blurryImg = await makeProductImage({ background: '#f3f4f6', variant: 'packaging-box', width: 220, height: 220, blurSigma: 9 });
    const sharpImg2 = await makeProductImage({ background: '#fef3c7', variant: 'dropper-macro', width: 768, height: 768 });

    const cBlurry = await assessToCandidate(assessor, 'med-blur', 1, blurryImg);
    const cSharp1 = await assessToCandidate(assessor, 'med-sharp-1', 2, sharpImg1);
    const cSharp2 = await assessToCandidate(assessor, 'med-sharp-2', 3, sharpImg2);

    const scoreBlurry = computeReferenceQualityScores(cBlurry.features!).qualityScore;
    const scoreSharp1 = computeReferenceQualityScores(cSharp1.features!).qualityScore;
    assert.ok(scoreSharp1 > scoreBlurry + 0.25, `Expected sharp (${scoreSharp1}) >> blurry (${scoreBlurry})`);

    const result = selectProductUnderstandingReferences([cBlurry, cSharp1, cSharp2]);
    assert.equal(result.selectedMediaIds.length, 2);
    assert.ok(!result.selectedMediaIds.includes('med-blur'));
    assert.ok(result.selectedMediaIds.includes('med-sharp-1'));
    assert.ok(result.selectedMediaIds.includes('med-sharp-2'));
  });

  it('RS-09 & RS-10: safely excludes undecodable/invalid images and returns empty selection when none are eligible', async () => {
    const assessor = new SharpDesignReferenceAssessor();
    const validImg = await makeProductImage({ background: '#f3f4f6', variant: 'bottle-front' });
    const corruptBytes = new Uint8Array(Buffer.from('not-a-valid-image-payload'));

    const cBad = await assessToCandidate(assessor, 'med-bad', 1, corruptBytes);
    const cGood = await assessToCandidate(assessor, 'med-good', 2, validImg);

    assert.equal(cBad.status, 'INVALID_IMAGE');
    const mixed = selectProductUnderstandingReferences([cBad, cGood]);
    assert.deepEqual(mixed.selectedMediaIds, ['med-good']);
    assert.equal(mixed.candidates.find((c) => c.mediaId === 'med-bad')?.exclusionReason, 'INVALID_IMAGE');

    const noneEligible = selectProductUnderstandingReferences([cBad]);
    assert.equal(noneEligible.eligibleReferenceCount, 0);
    assert.deepEqual(noneEligible.selectedMediaIds, []);
  });

  it('RS-11: breaks equal candidate scores deterministically by ordinal and mediaId', () => {
    const baseFeatures: ReferenceImageQualityFeatures = {
      width: 1024,
      height: 1024,
      format: 'jpeg',
      laplacianVariance: 500,
      meanLuminance: 130,
      stdLuminance: 45,
      centerMeanLuminance: 130,
      centerStdLuminance: 45,
      p05Luminance: 20,
      p95Luminance: 230,
      darkPixelRatio: 0.04,
      brightPixelRatio: 0.04,
      luminanceHistogram: [0.1, 0.1, 0.15, 0.15, 0.15, 0.15, 0.1, 0.1],
      pHash64: '0000000000000000',
    };
    const candidates: ReferenceCandidateInput[] = [
      { mediaId: 'med-b', ordinal: 2, sourceSha256: 'b'.repeat(64), isPrimary: false, status: 'ASSESSED', features: { ...baseFeatures, pHash64: 'ffffffff00000000' } },
      { mediaId: 'med-a', ordinal: 1, sourceSha256: 'a'.repeat(64), isPrimary: false, status: 'ASSESSED', features: { ...baseFeatures, pHash64: '00000000ffffffff' } },
      { mediaId: 'med-c', ordinal: 3, sourceSha256: 'c'.repeat(64), isPrimary: false, status: 'ASSESSED', features: { ...baseFeatures, pHash64: 'ffff0000ffff0000' } },
    ];

    const run1 = selectProductUnderstandingReferences(candidates);
    const run2 = selectProductUnderstandingReferences([...candidates].reverse());
    assert.deepEqual(run1.selectedMediaIds, ['med-a', 'med-b']);
    assert.deepEqual(run2.selectedMediaIds, run1.selectedMediaIds);
    assert.equal(run1.inputFingerprint, run2.inputFingerprint);
  });

  it('RS-12 & RS-13: respects eligible primary designation and auto-selects when primary is missing', async () => {
    const assessor = new SharpDesignReferenceAssessor();
    const img1 = await makeProductImage({ background: '#f3f4f6', variant: 'bottle-front', width: 640, height: 640 });
    const img2 = await makeProductImage({ background: '#fef3c7', variant: 'packaging-box', width: 1024, height: 1024 });

    const withPrimary = selectProductUnderstandingReferences([
      await assessToCandidate(assessor, 'med-primary', 1, img1, { isPrimary: true }),
      await assessToCandidate(assessor, 'med-alt', 2, img2, { isPrimary: false }),
    ]);
    assert.equal(withPrimary.selectedMediaIds[0], 'med-primary');
    assert.equal(withPrimary.candidates.find((c) => c.mediaId === 'med-primary')?.selectionReason, 'PRIMARY_DESIGNATION');

    const withoutPrimary = selectProductUnderstandingReferences([
      await assessToCandidate(assessor, 'med-1', 1, img1, { isPrimary: false }),
      await assessToCandidate(assessor, 'med-2', 2, img2, { isPrimary: false }),
    ]);
    assert.equal(withoutPrimary.selectedMediaIds.length, 2);
    assert.equal(
      withoutPrimary.candidates.find((c) => c.mediaId === withoutPrimary.selectedMediaIds[0])?.selectionReason,
      'HIGHEST_QUALITY',
    );
  });

  it('RS-14: excludes MISSING_ASSESSMENT candidates safely without throwing', async () => {
    const assessor = new SharpDesignReferenceAssessor();
    const valid = await assessToCandidate(assessor, 'med-ok', 2, await makeProductImage({ background: '#f3f4f6', variant: 'bottle-front' }));
    const missing: ReferenceCandidateInput = {
      mediaId: 'med-missing',
      ordinal: 1,
      sourceSha256: 'd'.repeat(64),
      isPrimary: true,
      status: 'MISSING_ASSESSMENT',
    };
    const result = selectProductUnderstandingReferences([missing, valid]);
    assert.deepEqual(result.selectedMediaIds, ['med-ok']);
    assert.equal(result.candidates.find((c) => c.mediaId === 'med-missing')?.exclusionReason, 'MISSING_ASSESSMENT');
  });

  it('RS-15 & RS-16: reuses cached assessment for unchanged content and invalidates when SHA-256 changes', async () => {
    const assessor = new SharpDesignReferenceAssessor();
    const img1 = await makeProductImage({ background: '#f3f4f6', variant: 'bottle-front' });
    const img2 = await makeProductImage({ background: '#fef3c7', variant: 'dropper-macro' });
    const sha1 = sha256Hex(img1);
    const sha2 = sha256Hex(img2);

    const first = await assessor.assessReference({
      mediaId: 'med-1', sourceSha256: sha1, derivativeSha256: sha1, mimeType: 'image/png', bytes: img1,
    });
    assert.equal(first.status, 'ASSESSED');
    assert.equal(first.features?.cached, false);

    // RS-15: identical SHA-256 hits cache
    const second = await assessor.assessReference({
      mediaId: 'med-1', sourceSha256: sha1, derivativeSha256: sha1, mimeType: 'image/png', bytes: img1,
    });
    assert.equal(second.status, 'ASSESSED');
    assert.equal(second.features?.cached, true);
    assert.equal(second.features?.pHash64, first.features?.pHash64);

    // RS-16: changed content SHA-256 bypasses stale cache and reassesses
    const updated = await assessor.assessReference({
      mediaId: 'med-1', sourceSha256: sha2, derivativeSha256: sha2, mimeType: 'image/png', bytes: img2,
    });
    assert.equal(updated.status, 'ASSESSED');
    assert.equal(updated.features?.cached, false);
    assert.notEqual(updated.features?.pHash64, first.features?.pHash64);
  });

  it('RS-17 & RS-18: accepts artistic dark backgrounds and pure white studio backgrounds with strong exposure scores', async () => {
    const assessor = new SharpDesignReferenceAssessor();
    const darkArtistic = await makeProductImage({ background: '#09090b', variant: 'bottle-front' });
    const whiteStudio = await makeProductImage({ background: '#ffffff', variant: 'packaging-box' });

    const cDark = await assessToCandidate(assessor, 'med-dark', 1, darkArtistic);
    const cWhite = await assessToCandidate(assessor, 'med-white', 2, whiteStudio);

    const sDark = computeReferenceQualityScores(cDark.features!);
    const sWhite = computeReferenceQualityScores(cWhite.features!);

    assert.ok(sDark.exposureScore >= 0.7, `Dark artistic exposureScore should stay high, got ${sDark.exposureScore}`);
    assert.ok(sWhite.exposureScore >= 0.7, `White studio exposureScore should stay high, got ${sWhite.exposureScore}`);
    assert.ok(sDark.qualityScore >= 0.65);
    assert.ok(sWhite.qualityScore >= 0.65);

    const result = selectProductUnderstandingReferences([cDark, cWhite]);
    assert.equal(result.eligibleReferenceCount, 2);
    assert.equal(result.selectedMediaIds.length, 2);
  });
});
