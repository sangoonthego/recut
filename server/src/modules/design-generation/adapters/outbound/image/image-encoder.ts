import sharp from 'sharp';
import type { ValidatedImageInfo } from '../../../application/ports/reference-processor';
import { DesignMediaError } from '../../../domain/errors';
import type { DesignImageMime } from '../../../domain/media';

export interface EncodeReferenceOptions {
  readonly maxReferenceBytes: number;
  readonly maxReferenceDimension: number;
  readonly maxInputPixels: number;
}

export interface EncodedReferenceCandidate {
  readonly bytes: Buffer;
  readonly mime: DesignImageMime;
  readonly width: number;
  readonly height: number;
}

interface EncodingStep {
  readonly mime: DesignImageMime;
  readonly quality?: number;
}

const SCALE_FACTORS = [1, 0.85, 0.7, 0.55, 0.4, 0.3] as const;

function buildEncodingPlan(sourceMime: DesignImageMime, hasAlpha: boolean): readonly EncodingStep[] {
  if (hasAlpha) {
    if (sourceMime === 'image/webp') {
      return [
        { mime: 'image/webp', quality: 92 },
        { mime: 'image/webp', quality: 84 },
        { mime: 'image/webp', quality: 75 },
      ];
    }
    return [
      { mime: 'image/png' },
      { mime: 'image/webp', quality: 92 },
      { mime: 'image/webp', quality: 82 },
    ];
  }
  if (sourceMime === 'image/png') {
    return [
      { mime: 'image/png' },
      { mime: 'image/webp', quality: 92 },
      { mime: 'image/jpeg', quality: 90 },
      { mime: 'image/jpeg', quality: 80 },
    ];
  }
  if (sourceMime === 'image/webp') {
    return [
      { mime: 'image/webp', quality: 92 },
      { mime: 'image/webp', quality: 82 },
      { mime: 'image/jpeg', quality: 88 },
    ];
  }
  return [
    { mime: 'image/jpeg', quality: 92 },
    { mime: 'image/jpeg', quality: 85 },
    { mime: 'image/jpeg', quality: 76 },
  ];
}

function computeTargetBounds(
  width: number,
  height: number,
  maxDimension: number,
  scaleFactor: number,
): { readonly width: number; readonly height: number } {
  const fitRatio = Math.min(1, maxDimension / Math.max(width, height));
  const combined = fitRatio * scaleFactor;
  return {
    width: Math.max(1, Math.round(width * combined)),
    height: Math.max(1, Math.round(height * combined)),
  };
}

async function renderAttempt(
  sourceBytes: Buffer,
  target: { readonly width: number; readonly height: number },
  step: EncodingStep,
  maxInputPixels: number,
): Promise<EncodedReferenceCandidate> {
  // Default Sharp output omits EXIF/IPTC/XMP/GPS metadata; .rotate() applies EXIF orientation first.
  let pipeline = sharp(sourceBytes, { failOn: 'error', limitInputPixels: maxInputPixels })
    .rotate()
    .resize({
      width: target.width,
      height: target.height,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .toColorspace('srgb');

  if (step.mime === 'image/png') {
    pipeline = pipeline.png({ compressionLevel: 9, adaptiveFiltering: true });
  } else if (step.mime === 'image/webp') {
    pipeline = pipeline.webp({ quality: step.quality ?? 90, effort: 4 });
  } else {
    pipeline = pipeline.jpeg({ quality: step.quality ?? 90, mozjpeg: true });
  }

  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
  return {
    bytes: data,
    mime: step.mime,
    width: info.width,
    height: info.height,
  };
}

/**
 * Deterministically applies EXIF orientation, strips metadata, preserves aspect ratio and alpha,
 * and finds the highest-fidelity encoding within maxReferenceBytes and maxReferenceDimension.
 */
export async function encodeNormalizedReference(
  sourceBytes: Buffer,
  sourceInfo: ValidatedImageInfo,
  options: EncodeReferenceOptions,
): Promise<EncodedReferenceCandidate> {
  const plan = buildEncodingPlan(sourceInfo.mime, sourceInfo.hasAlpha);

  for (const scale of SCALE_FACTORS) {
    const target = computeTargetBounds(
      sourceInfo.width,
      sourceInfo.height,
      options.maxReferenceDimension,
      scale,
    );
    for (const step of plan) {
      let candidate: EncodedReferenceCandidate;
      try {
        candidate = await renderAttempt(sourceBytes, target, step, options.maxInputPixels);
      } catch {
        throw new DesignMediaError('DESIGN_MEDIA_CORRUPTED', 'Failed to normalize reference image.');
      }
      if (
        candidate.bytes.length > 0
        && candidate.bytes.length <= options.maxReferenceBytes
        && candidate.width <= options.maxReferenceDimension
        && candidate.height <= options.maxReferenceDimension
      ) {
        return candidate;
      }
    }
  }

  throw new DesignMediaError(
    'DESIGN_REFERENCE_LIMIT_EXCEEDED',
    'Normalized reference could not satisfy configured byte and dimension limits.',
  );
}

