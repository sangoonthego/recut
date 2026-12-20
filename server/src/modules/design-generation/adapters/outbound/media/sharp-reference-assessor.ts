import sharp from 'sharp';
import type {
  DesignReferenceAssessorPort,
  ReferenceAssessmentInput,
  ReferenceAssessmentOutput,
} from '../../../application/ports/reference-assessor';
import {
  REFERENCE_SELECTION_ALGORITHM_VERSION,
  type ReferenceImageQualityFeatures,
} from '../../../domain/reference-selection';

const ASSESSMENT_MAX_SIDE = 256;
const PHASH_GRID_SIZE = 32;
const PHASH_DCT_LOW_FREQ = 8;
const SUPPORTED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const DEFAULT_CACHE_MAX_ENTRIES = 512;

// Precomputed 32x32 Type-II DCT cosine table for fast CPU 64-bit pHash (<0.5ms per image).
const DCT_COS: readonly (readonly number[])[] = Array.from({ length: PHASH_DCT_LOW_FREQ }, (_, u) =>
  Array.from({ length: PHASH_GRID_SIZE }, (_, x) =>
    Math.cos(((2 * x + 1) * u * Math.PI) / (2 * PHASH_GRID_SIZE)),
  ),
);

function computeDctPHash64(pixels32x32: Uint8Array): string {
  // Separable 2D DCT: horizontal pass (32 rows -> 8 low-freq cols), then vertical pass (8x8).
  const horiz = new Float64Array(PHASH_GRID_SIZE * PHASH_DCT_LOW_FREQ);
  for (let y = 0; y < PHASH_GRID_SIZE; y += 1) {
    const rowOffset = y * PHASH_GRID_SIZE;
    for (let u = 0; u < PHASH_DCT_LOW_FREQ; u += 1) {
      const cosU = DCT_COS[u]!;
      let sum = 0;
      for (let x = 0; x < PHASH_GRID_SIZE; x += 1) {
        sum += pixels32x32[rowOffset + x]! * cosU[x]!;
      }
      horiz[y * PHASH_DCT_LOW_FREQ + u] = sum;
    }
  }

  const coeffs = new Float64Array(PHASH_DCT_LOW_FREQ * PHASH_DCT_LOW_FREQ);
  for (let v = 0; v < PHASH_DCT_LOW_FREQ; v += 1) {
    const cosV = DCT_COS[v]!;
    for (let u = 0; u < PHASH_DCT_LOW_FREQ; u += 1) {
      let sum = 0;
      for (let y = 0; y < PHASH_GRID_SIZE; y += 1) {
        sum += horiz[y * PHASH_DCT_LOW_FREQ + u]! * cosV[y]!;
      }
      coeffs[v * PHASH_DCT_LOW_FREQ + u] = sum;
    }
  }

  // Mean of the 63 AC coefficients (exclude DC [0,0]) for illumination-invariant 64-bit DCT pHash.
  // Using the AC mean avoids the zero-median knife-edge on left-right symmetric studio packshots
  // where odd horizontal DCT terms cluster near zero.
  let acSum = 0;
  for (let i = 1; i < coeffs.length; i += 1) {
    acSum += coeffs[i]!;
  }
  const threshold = acSum / (coeffs.length - 1);

  let hash = 0n;
  for (let i = 0; i < 64; i += 1) {
    hash <<= 1n;
    if (i > 0 && coeffs[i]! > threshold) {
      hash |= 1n;
    }
  }
  return hash.toString(16).padStart(16, '0');
}

function computeGrayscaleStats(gray: Uint8Array, width: number, height: number): {
  readonly laplacianVariance: number;
  readonly meanLuminance: number;
  readonly stdLuminance: number;
  readonly centerMeanLuminance: number;
  readonly centerStdLuminance: number;
  readonly p05Luminance: number;
  readonly p95Luminance: number;
  readonly darkPixelRatio: number;
  readonly brightPixelRatio: number;
  readonly luminanceHistogram: readonly number[];
} {
  const total = width * height;
  if (total === 0) {
    return {
      laplacianVariance: 0,
      meanLuminance: 0,
      stdLuminance: 0,
      centerMeanLuminance: 0,
      centerStdLuminance: 0,
      p05Luminance: 0,
      p95Luminance: 0,
      darkPixelRatio: 1,
      brightPixelRatio: 0,
      luminanceHistogram: Array.from({ length: 8 }, () => 0),
    };
  }

  const hist256 = new Uint32Array(256);
  const hist8 = new Uint32Array(8);
  let sum = 0;
  let sumSq = 0;
  let darkCount = 0;
  let brightCount = 0;

  // Center 60% x 60% crop bounds
  const xMin = Math.floor(width * 0.2);
  const xMax = Math.max(xMin + 1, Math.ceil(width * 0.8));
  const yMin = Math.floor(height * 0.2);
  const yMax = Math.max(yMin + 1, Math.ceil(height * 0.8));
  let centerSum = 0;
  let centerSumSq = 0;
  let centerCount = 0;

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * width;
    const inCenterY = y >= yMin && y < yMax;
    for (let x = 0; x < width; x += 1) {
      const v = gray[rowStart + x]!;
      sum += v;
      sumSq += v * v;
      hist256[v] += 1;
      hist8[v >> 5] += 1;
      if (v <= 8) darkCount += 1;
      if (v >= 247) brightCount += 1;
      if (inCenterY && x >= xMin && x < xMax) {
        centerSum += v;
        centerSumSq += v * v;
        centerCount += 1;
      }
    }
  }

  const meanLuminance = sum / total;
  const stdLuminance = Math.sqrt(Math.max(0, sumSq / total - meanLuminance * meanLuminance));

  const centerMeanLuminance = centerCount > 0 ? centerSum / centerCount : meanLuminance;
  const centerStdLuminance = centerCount > 0
    ? Math.sqrt(Math.max(0, centerSumSq / centerCount - centerMeanLuminance * centerMeanLuminance))
    : stdLuminance;

  // Percentiles from 256-bin histogram
  const p05Target = Math.floor(total * 0.05);
  const p95Target = Math.floor(total * 0.95);
  let cumulative = 0;
  let p05Luminance = 0;
  let p95Luminance = 255;
  let foundP05 = false;
  for (let bin = 0; bin < 256; bin += 1) {
    cumulative += hist256[bin]!;
    if (!foundP05 && cumulative >= p05Target) {
      p05Luminance = bin;
      foundP05 = true;
    }
    if (cumulative >= p95Target) {
      p95Luminance = bin;
      break;
    }
  }

  // Variance of 4-neighbor Laplacian [0, 1, 0; 1, -4, 1; 0, 1, 0] over interior pixels.
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  if (width >= 3 && height >= 3) {
    for (let y = 1; y < height - 1; y += 1) {
      const row = y * width;
      const above = (y - 1) * width;
      const below = (y + 1) * width;
      for (let x = 1; x < width - 1; x += 1) {
        const lap =
          gray[above + x]!
          + gray[below + x]!
          + gray[row + x - 1]!
          + gray[row + x + 1]!
          - 4 * gray[row + x]!;
        lapSum += lap;
        lapSqSum += lap * lap;
        lapCount += 1;
      }
    }
  }
  const lapMean = lapCount > 0 ? lapSum / lapCount : 0;
  const laplacianVariance = lapCount > 0 ? Math.max(0, lapSqSum / lapCount - lapMean * lapMean) : 0;

  return {
    laplacianVariance,
    meanLuminance,
    stdLuminance,
    centerMeanLuminance,
    centerStdLuminance,
    p05Luminance,
    p95Luminance,
    darkPixelRatio: darkCount / total,
    brightPixelRatio: brightCount / total,
    luminanceHistogram: Array.from(hist8, (count) => count / total),
  };
}

export interface SharpDesignReferenceAssessorOptions {
  readonly maxCacheEntries?: number;
}

/**
 * Lightweight CPU-based reference image assessor built on Sharp and native Node.js.
 * Extracts EXIF-oriented resolution, Variance of Laplacian sharpness, exposure/contrast stats,
 * and 64-bit DCT pHash, with a bounded in-memory LRU cache keyed strictly by content SHA-256.
 */
export class SharpDesignReferenceAssessor implements DesignReferenceAssessorPort {
  private readonly cache = new Map<string, ReferenceImageQualityFeatures>();
  private readonly maxCacheEntries: number;

  constructor(options: SharpDesignReferenceAssessorOptions = {}) {
    this.maxCacheEntries = Math.max(0, options.maxCacheEntries ?? DEFAULT_CACHE_MAX_ENTRIES);
  }

  private cacheKey(input: ReferenceAssessmentInput): string {
    return `${input.sourceSha256}:${input.derivativeSha256}:${REFERENCE_SELECTION_ALGORITHM_VERSION}`;
  }

  private getCached(key: string): ReferenceImageQualityFeatures | undefined {
    if (this.maxCacheEntries === 0) return undefined;
    const hit = this.cache.get(key);
    if (!hit) return undefined;
    // Refresh LRU order
    this.cache.delete(key);
    this.cache.set(key, hit);
    return { ...hit, cached: true };
  }

  private setCached(key: string, features: ReferenceImageQualityFeatures): void {
    if (this.maxCacheEntries === 0) return;
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
    this.cache.set(key, { ...features, cached: false });
  }

  async assessReference(input: ReferenceAssessmentInput): Promise<ReferenceAssessmentOutput> {
    if (!input.bytes || input.bytes.byteLength === 0) {
      return { status: 'INVALID_IMAGE', errorDetail: 'Empty image payload.' };
    }

    const key = this.cacheKey(input);
    const cached = this.getCached(key);
    if (cached) {
      return { status: 'ASSESSED', features: cached };
    }

    try {
      const buffer = Buffer.from(input.bytes);
      const metadata = await sharp(buffer, { failOn: 'error' }).metadata();
      const format = metadata.format;
      if (!format || !SUPPORTED_FORMATS.has(format)) {
        return {
          status: 'INVALID_IMAGE',
          errorDetail: `Unsupported image format: ${String(format ?? 'unknown')}.`,
        };
      }

      // Compute EXIF-oriented dimensions without reading full-resolution raw pixels.
      const rotatedOrientation = metadata.orientation !== undefined && metadata.orientation >= 5 && metadata.orientation <= 8;
      const rawW = metadata.width ?? 0;
      const rawH = metadata.height ?? 0;
      const width = rotatedOrientation ? rawH : rawW;
      const height = rotatedOrientation ? rawW : rawH;
      if (width < 1 || height < 1) {
        return { status: 'INVALID_IMAGE', errorDetail: 'Image has invalid dimensions.' };
      }

      // Composite transparent PNG/WebP over neutral mid-gray so alpha cutouts aren't falsely dark.
      const base = sharp(buffer, { failOn: 'error' })
        .rotate()
        .flatten({ background: { r: 128, g: 128, b: 128 } })
        .greyscale();

      const [statsGrid, hashGrid] = await Promise.all([
        base
          .clone()
          .resize({
            width: ASSESSMENT_MAX_SIDE,
            height: ASSESSMENT_MAX_SIDE,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .raw()
          .toBuffer({ resolveWithObject: true }),
        base
          .clone()
          .resize({
            width: PHASH_GRID_SIZE,
            height: PHASH_GRID_SIZE,
            fit: 'fill',
          })
          .raw()
          .toBuffer(),
      ]);

      const stats = computeGrayscaleStats(
        new Uint8Array(statsGrid.data.buffer, statsGrid.data.byteOffset, statsGrid.data.byteLength),
        statsGrid.info.width,
        statsGrid.info.height,
      );
      const pHash64 = computeDctPHash64(
        new Uint8Array(hashGrid.buffer, hashGrid.byteOffset, hashGrid.byteLength),
      );

      const features: ReferenceImageQualityFeatures = {
        width,
        height,
        format: format as 'jpeg' | 'png' | 'webp',
        ...stats,
        pHash64,
        cached: false,
      };
      this.setCached(key, features);

      return { status: 'ASSESSED', features };
    } catch (error) {
      return {
        status: 'INVALID_IMAGE',
        errorDetail: error instanceof Error ? error.message.slice(0, 120) : 'Image decode failed.',
      };
    }
  }
}
