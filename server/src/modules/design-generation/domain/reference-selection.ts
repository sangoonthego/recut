import { canonicalDigest } from './digests';

export const REFERENCE_SELECTION_ALGORITHM_VERSION = 'lightweight-ref-select.v1';
export const MAX_SELECTED_ANALYSIS_REFERENCES = 2;

export const DEFAULT_QUALITY_WEIGHTS = Object.freeze({
  sharpness: 0.45,
  exposure: 0.30,
  resolution: 0.25,
});

export const DEFAULT_COMPLEMENTARY_WEIGHTS = Object.freeze({
  quality: 0.60,
  diversity: 0.40,
});

/**
 * Initial 64-bit DCT pHash Hamming distance threshold for near-duplicate detection.
 * Values <= 8 bits (<= 12.5% bit difference) are treated as near-duplicates for MVP selection.
 */
export const DEFAULT_NEAR_DUPLICATE_HAMMING_THRESHOLD = 8;

export const DEFAULT_MIN_COMPLEMENTARY_QUALITY = 0.28;
export const DEFAULT_MIN_PRIMARY_OVERRIDE_QUALITY = 0.22;
export const DEFAULT_PRIMARY_REPLACEMENT_DELTA = 0.35;

export type ReferenceAssessmentStatus =
  | 'ASSESSED'
  | 'INVALID_IMAGE'
  | 'UNAVAILABLE'
  | 'MISSING_ASSESSMENT';

export type ReferenceSelectionReason =
  | 'PRIMARY_DESIGNATION'
  | 'HIGHEST_QUALITY'
  | 'COMPLEMENTARY_REPRESENTATIVE';

export type ReferenceExclusionReason =
  | 'INVALID_IMAGE'
  | 'UNAVAILABLE'
  | 'MISSING_ASSESSMENT'
  | 'UNSUITABLE_QUALITY'
  | 'EXACT_DUPLICATE'
  | 'NEAR_DUPLICATE'
  | 'LOW_COMPLEMENTARY_QUALITY'
  | 'NOT_SELECTED_TOP_K';

export interface ReferenceImageQualityFeatures {
  readonly width: number;
  readonly height: number;
  readonly format: 'jpeg' | 'png' | 'webp';
  /** Variance of 4-neighbor Laplacian over canonical grayscale assessment grid. */
  readonly laplacianVariance: number;
  /** Global grayscale mean luminance [0, 255]. */
  readonly meanLuminance: number;
  /** Global grayscale standard deviation [0, 128]. */
  readonly stdLuminance: number;
  /** Center 60%x60% region mean luminance [0, 255] where product subject typically resides. */
  readonly centerMeanLuminance: number;
  /** Center 60%x60% region luminance standard deviation [0, 128]. */
  readonly centerStdLuminance: number;
  /** 5th percentile luminance [0, 255]. */
  readonly p05Luminance: number;
  /** 95th percentile luminance [0, 255]. */
  readonly p95Luminance: number;
  /** Fraction of near-black pixels (luminance <= 8) in [0, 1]. */
  readonly darkPixelRatio: number;
  /** Fraction of near-white pixels (luminance >= 247) in [0, 1]. */
  readonly brightPixelRatio: number;
  /** Normalized 8-bin luminance histogram summing to ~1.0. */
  readonly luminanceHistogram: readonly number[];
  /** 16-char lowercase hex 64-bit DCT perceptual hash. */
  readonly pHash64: string;
  /** Whether the assessment came from an unchanged-content cache hit. */
  readonly cached?: boolean;
}

export interface ReferenceQualityScores {
  readonly sharpnessScore: number;
  readonly exposureScore: number;
  readonly resolutionScore: number;
  readonly qualityScore: number;
}

export interface ReferenceCandidateInput {
  readonly mediaId: string;
  readonly ordinal: number;
  readonly sourceSha256: string;
  readonly derivativeSha256?: string;
  readonly isPrimary: boolean;
  readonly status: ReferenceAssessmentStatus;
  readonly features?: ReferenceImageQualityFeatures;
  readonly errorDetail?: string;
}

export interface ReferenceCandidateAssessment {
  readonly mediaId: string;
  readonly ordinal: number;
  readonly sourceSha256: string;
  readonly isPrimary: boolean;
  readonly status: ReferenceAssessmentStatus;
  readonly eligible: boolean;
  readonly selected: boolean;
  readonly selectionRank: number | null;
  readonly selectionReason: ReferenceSelectionReason | null;
  readonly exclusionReason: ReferenceExclusionReason | null;
  readonly qualityScore: number | null;
  readonly sharpnessScore: number | null;
  readonly exposureScore: number | null;
  readonly resolutionScore: number | null;
  readonly visualDiversityScore: number | null;
  readonly complementaryScore: number | null;
  readonly pHash64: string | null;
  readonly hammingDistanceToPrimary: number | null;
  readonly duplicateOfMediaId: string | null;
  readonly cachedAssessment: boolean;
}

export interface ReferenceSelectionResult {
  readonly algorithmVersion: string;
  readonly submittedReferenceCount: number;
  readonly eligibleReferenceCount: number;
  readonly selectedMediaIds: readonly string[];
  readonly candidates: readonly ReferenceCandidateAssessment[];
  readonly inputFingerprint: string;
}

export interface ReferenceSelectionOptions {
  readonly maxSelected?: number;
  readonly nearDuplicateHammingThreshold?: number;
  readonly minComplementaryQuality?: number;
  readonly qualityWeights?: {
    readonly sharpness: number;
    readonly exposure: number;
    readonly resolution: number;
  };
  readonly complementaryWeights?: {
    readonly quality: number;
    readonly diversity: number;
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/**
 * Exact Hamming distance between two 16-hex-char (64-bit) perceptual hashes.
 */
export function hammingDistance64(hexA: string, hexB: string): number {
  if (!/^[0-9a-f]{16}$/i.test(hexA) || !/^[0-9a-f]{16}$/i.test(hexB)) {
    return 64;
  }
  let xor = BigInt(`0x${hexA}`) ^ BigInt(`0x${hexB}`);
  let bits = 0;
  while (xor > 0n) {
    xor &= xor - 1n;
    bits += 1;
  }
  return bits;
}

/**
 * Computes normalized [0, 1] quality scores from lightweight CPU image features.
 * Deliberately preserves dark artistic backgrounds and white studio backgrounds by evaluating
 * dynamic contrast spread and center subject exposure rather than penalizing global mean luminance.
 */
export function computeReferenceQualityScores(
  features: ReferenceImageQualityFeatures,
  weights: { readonly sharpness: number; readonly exposure: number; readonly resolution: number } = DEFAULT_QUALITY_WEIGHTS,
): ReferenceQualityScores {
  const minSide = Math.max(0, Math.min(features.width, features.height));
  // Resolution suitability: >= 768px min side -> 1.0, smoothly scaled down below that.
  const resolutionScore = minSide >= 768
    ? 1
    : minSide >= 512
      ? 0.78 + ((minSide - 512) / 256) * 0.22
      : minSide >= 256
        ? 0.45 + ((minSide - 256) / 256) * 0.33
        : minSide >= 64
          ? 0.15 + ((minSide - 64) / 192) * 0.30
          : clamp01((minSide / 64) * 0.15);

  // Sharpness suitability: log-scaled Variance of Laplacian (calibrated on 256px grayscale grid).
  const sharpnessScore = clamp01(
    Math.log1p(Math.max(0, features.laplacianVariance)) / Math.log1p(900),
  );

  // Exposure suitability:
  // 1) Dynamic contrast spread (p95 - p05) and subject/center stdDev verify real visual detail
  //    even when the backdrop is dark artistic charcoal or pure studio white.
  // 2) Center exposure band [24, 236] avoids penalizing studio white or moody dark borders.
  const dynamicRange = Math.max(0, features.p95Luminance - features.p05Luminance);
  const contrastSignal = clamp01(
    0.55 * clamp01(dynamicRange / 140)
    + 0.45 * clamp01(Math.max(features.stdLuminance, features.centerStdLuminance) / 42),
  );

  const centerLum = features.centerMeanLuminance;
  const centerExposure = centerLum >= 28 && centerLum <= 232
    ? 1
    : centerLum < 28
      ? clamp01(0.25 + (centerLum / 28) * 0.75)
      : clamp01(0.25 + ((255 - centerLum) / 23) * 0.75);

  // Penalize only extreme full-frame clipping (nearly all pixels crushed black or blown white).
  const severeClipping =
    (features.darkPixelRatio > 0.94 && features.centerStdLuminance < 8)
    || (features.brightPixelRatio > 0.94 && features.centerStdLuminance < 8);
  const clippingPenalty = severeClipping ? 0.2 : 1;

  // Flat uniform frames (e.g. solid-color synthetic images) retain a small non-zero baseline so
  // single-image test fixtures remain decodable/usable while real sharp photos outrank them cleanly.
  const isNearUniform = dynamicRange < 6 && features.stdLuminance < 2.5;
  const exposureScore = isNearUniform
    ? 0.25
    : clamp01((0.60 * contrastSignal + 0.40 * centerExposure) * clippingPenalty);

  const qualityScore = clamp01(
    weights.sharpness * sharpnessScore
    + weights.exposure * exposureScore
    + weights.resolution * resolutionScore,
  );

  return {
    sharpnessScore: round4(sharpnessScore),
    exposureScore: round4(exposureScore),
    resolutionScore: round4(resolutionScore),
    qualityScore: round4(qualityScore),
  };
}

/**
 * Lightweight visual diversity score in [0, 1] combining perceptual hash distance and
 * luminance histogram L1 distance. Not a claim of semantic complementarity.
 */
export function computeVisualDiversityScore(
  primary: ReferenceImageQualityFeatures,
  candidate: ReferenceImageQualityFeatures,
): { readonly hammingDistance: number; readonly visualDiversityScore: number } {
  const hammingDistance = hammingDistance64(primary.pHash64, candidate.pHash64);
  const perceptualComponent = clamp01(hammingDistance / 32);

  const bins = Math.min(primary.luminanceHistogram.length, candidate.luminanceHistogram.length);
  let histL1 = 0;
  for (let i = 0; i < bins; i += 1) {
    histL1 += Math.abs((primary.luminanceHistogram[i] ?? 0) - (candidate.luminanceHistogram[i] ?? 0));
  }
  // L1 distance between two probability histograms is in [0, 2].
  const histogramComponent = bins > 0 ? clamp01(histL1 / 2) : perceptualComponent;

  return {
    hammingDistance,
    visualDiversityScore: round4(clamp01(0.70 * perceptualComponent + 0.30 * histogramComponent)),
  };
}

interface ScoredCandidate {
  readonly input: ReferenceCandidateInput;
  readonly scores: ReferenceQualityScores;
  readonly features: ReferenceImageQualityFeatures;
}

function compareQualityDesc(a: ScoredCandidate, b: ScoredCandidate): number {
  if (b.scores.qualityScore !== a.scores.qualityScore) {
    return b.scores.qualityScore - a.scores.qualityScore;
  }
  if (b.scores.resolutionScore !== a.scores.resolutionScore) {
    return b.scores.resolutionScore - a.scores.resolutionScore;
  }
  if (b.scores.sharpnessScore !== a.scores.sharpnessScore) {
    return b.scores.sharpnessScore - a.scores.sharpnessScore;
  }
  if (a.input.ordinal !== b.input.ordinal) {
    return a.input.ordinal - b.input.ordinal;
  }
  return a.input.mediaId.localeCompare(b.input.mediaId);
}

/**
 * Deterministically selects 1–2 representative references from 1–10 uploaded campaign references.
 * Never mutates or deletes campaign references; unselected candidates retain explicit exclusion reasons.
 */
export function selectProductUnderstandingReferences(
  candidates: readonly ReferenceCandidateInput[],
  options: ReferenceSelectionOptions = {},
): ReferenceSelectionResult {
  const maxSelected = Math.max(1, Math.min(MAX_SELECTED_ANALYSIS_REFERENCES, options.maxSelected ?? MAX_SELECTED_ANALYSIS_REFERENCES));
  const nearDuplicateThreshold = options.nearDuplicateHammingThreshold ?? DEFAULT_NEAR_DUPLICATE_HAMMING_THRESHOLD;
  const minComplementaryQuality = options.minComplementaryQuality ?? DEFAULT_MIN_COMPLEMENTARY_QUALITY;
  const qualityWeights = options.qualityWeights ?? DEFAULT_QUALITY_WEIGHTS;
  const complementaryWeights = options.complementaryWeights ?? DEFAULT_COMPLEMENTARY_WEIGHTS;

  const sortedInputs = [...candidates].sort((a, b) =>
    a.ordinal !== b.ordinal ? a.ordinal - b.ordinal : a.mediaId.localeCompare(b.mediaId),
  );

  const scoredEligible: ScoredCandidate[] = [];
  const invalidAssessments = new Map<string, ReferenceCandidateAssessment>();

  for (const input of sortedInputs) {
    if (input.status !== 'ASSESSED' || !input.features || input.features.width < 1 || input.features.height < 1) {
      const exclusionReason: ReferenceExclusionReason =
        input.status === 'UNAVAILABLE'
          ? 'UNAVAILABLE'
          : input.status === 'MISSING_ASSESSMENT'
            ? 'MISSING_ASSESSMENT'
            : 'INVALID_IMAGE';
      invalidAssessments.set(input.mediaId, {
        mediaId: input.mediaId,
        ordinal: input.ordinal,
        sourceSha256: input.sourceSha256,
        isPrimary: input.isPrimary,
        status: input.status === 'ASSESSED' ? 'INVALID_IMAGE' : input.status,
        eligible: false,
        selected: false,
        selectionRank: null,
        selectionReason: null,
        exclusionReason,
        qualityScore: null,
        sharpnessScore: null,
        exposureScore: null,
        resolutionScore: null,
        visualDiversityScore: null,
        complementaryScore: null,
        pHash64: null,
        hammingDistanceToPrimary: null,
        duplicateOfMediaId: null,
        cachedAssessment: false,
      });
      continue;
    }

    const scores = computeReferenceQualityScores(input.features, qualityWeights);
    scoredEligible.push({ input, scores, features: input.features });
  }

  // Exact duplicate deduplication by source content SHA-256 (B01, B03).
  const byContentHash = new Map<string, ScoredCandidate[]>();
  for (const item of scoredEligible) {
    const key = item.input.sourceSha256 || item.input.derivativeSha256 || item.input.mediaId;
    const group = byContentHash.get(key);
    if (group) group.push(item);
    else byContentHash.set(key, [item]);
  }

  const uniqueEligible: ScoredCandidate[] = [];
  const exactDuplicateOf = new Map<string, string>();
  for (const group of byContentHash.values()) {
    const ranked = [...group].sort((a, b) => {
      if (a.input.isPrimary !== b.input.isPrimary) return a.input.isPrimary ? -1 : 1;
      return compareQualityDesc(a, b);
    });
    const keeper = ranked[0]!;
    uniqueEligible.push(keeper);
    for (let i = 1; i < ranked.length; i += 1) {
      exactDuplicateOf.set(ranked[i]!.input.mediaId, keeper.input.mediaId);
    }
  }

  const selectedMediaIds: string[] = [];
  const selectionRankByMedia = new Map<string, number>();
  const selectionReasonByMedia = new Map<string, ReferenceSelectionReason>();
  const exclusionReasonByMedia = new Map<string, ReferenceExclusionReason>();
  const diversityByMedia = new Map<string, number>();
  const complementaryByMedia = new Map<string, number>();
  const hammingByMedia = new Map<string, number>();
  const duplicateOfByMedia = new Map<string, string>(exactDuplicateOf);

  for (const [dupId] of exactDuplicateOf) {
    exclusionReasonByMedia.set(dupId, 'EXACT_DUPLICATE');
  }

  if (uniqueEligible.length > 0) {
    const qualityRanked = [...uniqueEligible].sort(compareQualityDesc);
    const bestOverall = qualityRanked[0]!;
    const designatedPrimary = uniqueEligible.find((c) => c.input.isPrimary);

    // C01: Respect legitimate primary designation when eligible and sufficiently suitable.
    const primaryIsSuitable = designatedPrimary !== undefined && (
      designatedPrimary.scores.qualityScore >= DEFAULT_MIN_PRIMARY_OVERRIDE_QUALITY
      || bestOverall.scores.qualityScore - designatedPrimary.scores.qualityScore < DEFAULT_PRIMARY_REPLACEMENT_DELTA
    );

    const primary = primaryIsSuitable ? designatedPrimary : bestOverall;
    const primaryReason: ReferenceSelectionReason = primaryIsSuitable
      ? 'PRIMARY_DESIGNATION'
      : 'HIGHEST_QUALITY';

    selectedMediaIds.push(primary.input.mediaId);
    selectionRankByMedia.set(primary.input.mediaId, 1);
    selectionReasonByMedia.set(primary.input.mediaId, primaryReason);
    hammingByMedia.set(primary.input.mediaId, 0);

    // C02: Select at most one complementary representative when a non-redundant, suitable candidate exists.
    if (maxSelected >= 2 && uniqueEligible.length > 1) {
      const complementaryPool: {
        readonly candidate: ScoredCandidate;
        readonly complementaryScore: number;
        readonly visualDiversityScore: number;
        readonly hammingDistance: number;
      }[] = [];

      for (const candidate of uniqueEligible) {
        if (candidate.input.mediaId === primary.input.mediaId) continue;

        const { hammingDistance, visualDiversityScore } = computeVisualDiversityScore(
          primary.features,
          candidate.features,
        );
        hammingByMedia.set(candidate.input.mediaId, hammingDistance);
        diversityByMedia.set(candidate.input.mediaId, visualDiversityScore);

        if (hammingDistance <= nearDuplicateThreshold) {
          exclusionReasonByMedia.set(candidate.input.mediaId, 'NEAR_DUPLICATE');
          duplicateOfByMedia.set(candidate.input.mediaId, primary.input.mediaId);
          continue;
        }

        const complementaryScore = round4(clamp01(
          complementaryWeights.quality * candidate.scores.qualityScore
          + complementaryWeights.diversity * visualDiversityScore,
        ));
        complementaryByMedia.set(candidate.input.mediaId, complementaryScore);

        // Do not force a severely degraded 2nd image when primary is already high quality.
        if (
          candidate.scores.qualityScore < minComplementaryQuality
          && primary.scores.qualityScore >= 0.45
        ) {
          exclusionReasonByMedia.set(candidate.input.mediaId, 'LOW_COMPLEMENTARY_QUALITY');
          continue;
        }

        complementaryPool.push({
          candidate,
          complementaryScore,
          visualDiversityScore,
          hammingDistance,
        });
      }

      if (complementaryPool.length > 0) {
        complementaryPool.sort((a, b) => {
          if (b.complementaryScore !== a.complementaryScore) {
            return b.complementaryScore - a.complementaryScore;
          }
          if (b.candidate.scores.qualityScore !== a.candidate.scores.qualityScore) {
            return b.candidate.scores.qualityScore - a.candidate.scores.qualityScore;
          }
          if (b.visualDiversityScore !== a.visualDiversityScore) {
            return b.visualDiversityScore - a.visualDiversityScore;
          }
          return compareQualityDesc(a.candidate, b.candidate);
        });

        const second = complementaryPool[0]!;
        selectedMediaIds.push(second.candidate.input.mediaId);
        selectionRankByMedia.set(second.candidate.input.mediaId, 2);
        selectionReasonByMedia.set(second.candidate.input.mediaId, 'COMPLEMENTARY_REPRESENTATIVE');

        for (let i = 1; i < complementaryPool.length; i += 1) {
          exclusionReasonByMedia.set(complementaryPool[i]!.candidate.input.mediaId, 'NOT_SELECTED_TOP_K');
        }
      }
    } else {
      for (const candidate of uniqueEligible) {
        if (candidate.input.mediaId !== primary.input.mediaId) {
          exclusionReasonByMedia.set(candidate.input.mediaId, 'NOT_SELECTED_TOP_K');
        }
      }
    }
  }

  const scoredByMedia = new Map(scoredEligible.map((item) => [item.input.mediaId, item]));
  const finalCandidates: ReferenceCandidateAssessment[] = sortedInputs.map((input) => {
    const invalid = invalidAssessments.get(input.mediaId);
    if (invalid) return invalid;

    const scored = scoredByMedia.get(input.mediaId)!;
    const rank = selectionRankByMedia.get(input.mediaId) ?? null;
    const selected = rank !== null;
    return {
      mediaId: input.mediaId,
      ordinal: input.ordinal,
      sourceSha256: input.sourceSha256,
      isPrimary: input.isPrimary,
      status: 'ASSESSED',
      eligible: true,
      selected,
      selectionRank: rank,
      selectionReason: selectionReasonByMedia.get(input.mediaId) ?? null,
      exclusionReason: selected ? null : (exclusionReasonByMedia.get(input.mediaId) ?? 'NOT_SELECTED_TOP_K'),
      qualityScore: scored.scores.qualityScore,
      sharpnessScore: scored.scores.sharpnessScore,
      exposureScore: scored.scores.exposureScore,
      resolutionScore: scored.scores.resolutionScore,
      visualDiversityScore: diversityByMedia.get(input.mediaId) ?? null,
      complementaryScore: complementaryByMedia.get(input.mediaId) ?? null,
      pHash64: scored.features.pHash64,
      hammingDistanceToPrimary: hammingByMedia.get(input.mediaId) ?? null,
      duplicateOfMediaId: duplicateOfByMedia.get(input.mediaId) ?? null,
      cachedAssessment: Boolean(scored.features.cached),
    };
  });

  const inputFingerprint = canonicalDigest({
    algorithmVersion: REFERENCE_SELECTION_ALGORITHM_VERSION,
    maxSelected,
    nearDuplicateThreshold,
    minComplementaryQuality,
    qualityWeights,
    complementaryWeights,
    candidates: finalCandidates.map((c) => ({
      mediaId: c.mediaId,
      ordinal: c.ordinal,
      sourceSha256: c.sourceSha256,
      isPrimary: c.isPrimary,
      status: c.status,
      pHash64: c.pHash64,
      qualityScore: c.qualityScore,
    })),
  });

  return {
    algorithmVersion: REFERENCE_SELECTION_ALGORITHM_VERSION,
    submittedReferenceCount: sortedInputs.length,
    eligibleReferenceCount: scoredEligible.length,
    selectedMediaIds,
    candidates: finalCandidates,
    inputFingerprint,
  };
}
