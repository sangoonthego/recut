import { createHash } from 'node:crypto';
import sharp, { type Metadata } from 'sharp';
import { freeze, GenerationError } from '../../src/generation-preparation/generation-spec';
import type { WorkerProfile } from '../../src/design-generation/contract';
import type { CampaignSelectedMediaInput } from '../../src/design-generation/evidence/input-coverage';
import type { ReferenceRole } from '../../src/design-generation/planning/reference-evidence';

export const P05_REFERENCE_PREPROCESSING_VERSION = 'p05-sharp-eval-normalizer.v1';

export type ReferenceLifecycleStage =
  | 'REGISTERED'
  | 'RETRIEVED'
  | 'TECHNICALLY_VALIDATED'
  | 'VISUALLY_REVIEWED'
  | 'IDENTITY_CONFIRMED'
  | 'ELIGIBLE'
  | 'EXCLUDED_OR_UNRESOLVED';

export interface PreparedReferenceDerivative {
  readonly mediaId: string;
  readonly inputOrder: number;
  readonly provenanceKind: 'REAL_AUTHORIZED' | 'SYNTHETIC';
  readonly sourceSha256: string;
  readonly derivativeSha256: string;
  readonly sourceBytes: number;
  readonly derivativeBytes: number;
  readonly sourceMime: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly derivativeMime: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly sourceDimensions: { readonly width: number; readonly height: number };
  readonly derivativeDimensions: { readonly width: number; readonly height: number };
  readonly preprocessingVersion: string;
  readonly orientationHandling: 'EXIF_AUTO_ROTATE_PRESERVE_GEOMETRY';
  readonly encodingParameters: string;
  readonly lifecycleStages: readonly ReferenceLifecycleStage[];
  readonly visuallyReviewed: boolean;
  readonly identityStatus: 'MATCH' | 'MISMATCH' | 'UNRESOLVED';
  readonly explicitRoles: readonly ReferenceRole[];
  readonly derivativeBuffer: Buffer;
}

export interface PrepareReferenceInput {
  readonly mediaId: string;
  readonly inputOrder: number;
  readonly bytes: Buffer;
  readonly provenanceKind: 'REAL_AUTHORIZED' | 'SYNTHETIC';
  readonly visuallyReviewed?: boolean;
  readonly userConfirmedIdentity?: 'MATCH' | 'MISMATCH' | 'UNRESOLVED';
  readonly explicitRoles?: readonly ReferenceRole[];
  readonly quality?: 'USABLE' | 'LIMITED' | 'UNUSABLE';
  readonly backgroundComplexity?: 'CLEAN' | 'COMPLEX' | 'UNKNOWN';
  readonly profile: WorkerProfile;
}

const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const MAX_DIMENSION = 4096;
const MIN_DIMENSION = 16;
const TARGET_MAX_EDGE = 1024;

function sha256Buffer(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

function mapSharpFormatToMime(format: string | undefined): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (format === 'png') return 'image/png';
  if (format === 'jpeg' || format === 'jpg') return 'image/jpeg';
  if (format === 'webp') return 'image/webp';
  return null;
}

/**
 * Evaluation-owned Sharp wrapper matching Worker reference limits without mutating source bytes
 * or fabricating semantic visual identity. Never crops, recolors, or alters product geometry.
 */
export async function prepareReferenceDerivativeFromBuffer(
  input: PrepareReferenceInput,
): Promise<{
  readonly derivative: PreparedReferenceDerivative;
  readonly mediaInput: CampaignSelectedMediaInput;
}> {
  if (!Buffer.isBuffer(input.bytes) || input.bytes.byteLength === 0 || input.bytes.byteLength > MAX_INPUT_BYTES) {
    throw new GenerationError('DESIGN_REFERENCE_INVALID', false, [`invalid_size:${input.mediaId}`]);
  }

  let meta: Metadata;
  try {
    meta = await sharp(input.bytes, { limitInputPixels: MAX_DIMENSION * MAX_DIMENSION }).metadata();
  } catch {
    throw new GenerationError('DESIGN_REFERENCE_INVALID', false, [`unreadable_image:${input.mediaId}`]);
  }

  const sourceMime = mapSharpFormatToMime(meta.format);
  const srcW = meta.width ?? 0;
  const srcH = meta.height ?? 0;
  const isAnimated = (meta.pages ?? 1) > 1;
  if (!sourceMime || isAnimated || srcW < MIN_DIMENSION || srcH < MIN_DIMENSION || srcW > MAX_DIMENSION || srcH > MAX_DIMENSION) {
    throw new GenerationError('DESIGN_REFERENCE_INVALID', false, [`unsupported_format_or_dimensions:${input.mediaId}`]);
  }

  const sourceSha256 = sha256Buffer(input.bytes);
  // Deterministic geometry-preserving pipeline: EXIF auto-orient + aspect-preserving inside fit.
  const basePipeline = () =>
    sharp(input.bytes, { limitInputPixels: MAX_DIMENSION * MAX_DIMENSION })
      .rotate()
      .resize({ width: TARGET_MAX_EDGE, height: TARGET_MAX_EDGE, fit: 'inside', withoutEnlargement: true });

  let derivativeBuffer = await basePipeline().png({ compressionLevel: 9, palette: false }).toBuffer();
  let derivativeMime: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png';
  let encodingParameters = 'png(compressionLevel=9,palette=false,fit=inside,maxEdge=1024)';

  if (derivativeBuffer.byteLength > input.profile.maxReferenceBytes) {
    derivativeBuffer = await basePipeline().webp({ quality: 92, effort: 4 }).toBuffer();
    derivativeMime = 'image/webp';
    encodingParameters = 'webp(quality=92,effort=4,fit=inside,maxEdge=1024)';
  }
  if (derivativeBuffer.byteLength > input.profile.maxReferenceBytes) {
    throw new GenerationError('DESIGN_REFERENCE_LIMIT', false, [`exceeds_max_ref_bytes:${input.mediaId}`]);
  }

  const outMeta = await sharp(derivativeBuffer).metadata();
  const outW = outMeta.width ?? 0;
  const outH = outMeta.height ?? 0;
  if (outW < MIN_DIMENSION || outH < MIN_DIMENSION) {
    throw new GenerationError('DESIGN_REFERENCE_INVALID', false, [`invalid_derivative:${input.mediaId}`]);
  }

  const derivativeSha256 = sha256Buffer(derivativeBuffer);
  // Technical decoding NEVER establishes visual identity or semantic roles.
  const visuallyReviewed = Boolean(input.visuallyReviewed);
  const identityStatus: 'MATCH' | 'MISMATCH' | 'UNRESOLVED' = visuallyReviewed
    ? (input.userConfirmedIdentity ?? 'UNRESOLVED')
    : 'UNRESOLVED';
  const explicitRoles: readonly ReferenceRole[] = visuallyReviewed && input.explicitRoles
    ? [...input.explicitRoles]
    : [];

  const stages: ReferenceLifecycleStage[] = ['REGISTERED', 'RETRIEVED', 'TECHNICALLY_VALIDATED'];
  if (visuallyReviewed) stages.push('VISUALLY_REVIEWED');
  if (identityStatus === 'MATCH') {
    stages.push('IDENTITY_CONFIRMED', 'ELIGIBLE');
  } else {
    stages.push('EXCLUDED_OR_UNRESOLVED');
  }

  const derivative: PreparedReferenceDerivative = {
    mediaId: input.mediaId,
    inputOrder: input.inputOrder,
    provenanceKind: input.provenanceKind,
    sourceSha256,
    derivativeSha256,
    sourceBytes: input.bytes.byteLength,
    derivativeBytes: derivativeBuffer.byteLength,
    sourceMime,
    derivativeMime,
    sourceDimensions: freeze({ width: srcW, height: srcH }),
    derivativeDimensions: freeze({ width: outW, height: outH }),
    preprocessingVersion: P05_REFERENCE_PREPROCESSING_VERSION,
    orientationHandling: 'EXIF_AUTO_ROTATE_PRESERVE_GEOMETRY',
    encodingParameters,
    lifecycleStages: freeze(stages),
    visuallyReviewed,
    identityStatus,
    explicitRoles: freeze([...explicitRoles]),
    derivativeBuffer,
  };

  const mediaInput: CampaignSelectedMediaInput = freeze({
    mediaId: input.mediaId,
    inputOrder: input.inputOrder,
    contentDigest: derivativeSha256,
    registered: true,
    retrievalStatus: 'RETRIEVED',
    validationStatus: 'VALID',
    derivativeAssetId: `drv_${input.mediaId}_${derivativeSha256.slice(0, 12)}`,
    derivativeSha256,
    sizeBytes: derivativeBuffer.byteLength,
    width: outW,
    height: outH,
    mimeType: derivativeMime,
    quality: input.quality ?? 'USABLE',
    userConfirmedIdentity: identityStatus === 'UNRESOLVED' ? 'UNKNOWN' : identityStatus,
    explicitRoles: explicitRoles.length > 0 ? [...explicitRoles] : undefined,
    backgroundComplexity: input.backgroundComplexity,
  });

  return { derivative, mediaInput };
}

export async function prepareReferenceDerivativeFromReader(
  filePath: string,
  readBytes: (path: string) => Promise<Buffer>,
  options: Omit<PrepareReferenceInput, 'bytes'>,
): Promise<{
  readonly derivative: PreparedReferenceDerivative;
  readonly mediaInput: CampaignSelectedMediaInput;
}> {
  let bytes: Buffer;
  try {
    bytes = await readBytes(filePath);
  } catch {
    throw new GenerationError('DESIGN_REFERENCE_INVALID', false, [`unreadable_file:${options.mediaId}`]);
  }
  return prepareReferenceDerivativeFromBuffer({ ...options, bytes });
}
