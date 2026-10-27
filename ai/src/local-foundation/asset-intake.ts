import sharp, { type Metadata } from 'sharp';
import { sha256 } from './context';
import { LocalFoundationError, type AlphaStatistics, type AssetIntakeResult, type AssetLimits,
  type AssetResolver, type Diagnostic, type ValidatedGenerationContext, type VerifiedImageAsset } from './types';

export const DEFAULT_ASSET_LIMITS: Readonly<AssetLimits> = Object.freeze({
  maxBytes: 16 * 1024 * 1024, maxPixels: 16 * 1024 * 1024, maxDimension: 4096,
});

const mediaTypes: Readonly<Record<string, string>> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };

export function alphaStatistics(rgba: Uint8Array): AlphaStatistics {
  let min = 255, max = 0, transparentPixels = 0, opaquePixels = 0, partialPixels = 0;
  for (let offset = 3; offset < rgba.length; offset += 4) {
    const alpha = rgba[offset];
    min = Math.min(min, alpha); max = Math.max(max, alpha);
    if (alpha === 0) transparentPixels++;
    else if (alpha === 255) opaquePixels++;
    else partialPixels++;
  }
  return { min, max, transparentPixels, opaquePixels, partialPixels };
}

function assetLimits(options: Partial<AssetLimits>): AssetLimits {
  const limits = { ...DEFAULT_ASSET_LIMITS, ...options };
  if (Object.values(limits).some(value => !Number.isSafeInteger(value) || value <= 0))
    throw new LocalFoundationError('LF_ASSET_LIMITS_INVALID');
  return limits;
}

/** Byte/media computation only. The caller injects all resource access. */
export async function intakeAssets(validated: ValidatedGenerationContext, resolver: AssetResolver,
  options: Partial<AssetLimits> = {}): Promise<AssetIntakeResult> {
  const limits = assetLimits(options);
  const assets: VerifiedImageAsset[] = [], diagnostics: Diagnostic[] = [];
  // Neither a resolver nor a retained result may mutate the caller's context or source bytes.
  for (const declaration of structuredClone(validated.context.assets)) {
    try {
      if (declaration.reference.kind !== 'package-relative')
        throw new LocalFoundationError('LF_ASSET_REFERENCE_UNSUPPORTED');
      const resolved = await resolver.resolve(structuredClone(declaration), { ...limits });
      if (!resolved) throw new LocalFoundationError('LF_ASSET_MISSING');
      const bytes = Buffer.from(resolved.bytes);
      if (bytes.length === 0) throw new LocalFoundationError('LF_ASSET_EMPTY');
      if (bytes.length > limits.maxBytes) throw new LocalFoundationError('LF_ASSET_BYTE_LIMIT');
      const digest = sha256(bytes);
      if (declaration.sha256 !== undefined && digest !== declaration.sha256)
        throw new LocalFoundationError('LF_ASSET_HASH_MISMATCH');
      if (declaration.required && !declaration.sha256)
        throw new LocalFoundationError('LF_ASSET_HASH_REQUIRED');
      let metadata: Metadata;
      try { metadata = await sharp(bytes, { limitInputPixels: false, failOn: 'warning' }).metadata(); }
      catch { throw new LocalFoundationError('LF_ASSET_DECODE_FAILED'); }
      const mediaType = mediaTypes[metadata.format ?? ''];
      if (!mediaType) throw new LocalFoundationError('LF_ASSET_MEDIA_UNSUPPORTED');
      if (declaration.mediaType !== mediaType) throw new LocalFoundationError('LF_ASSET_MIME_MISMATCH');
      if ((metadata.pages ?? 1) !== 1) throw new LocalFoundationError('LF_ASSET_MULTIFRAME_UNSUPPORTED');
      const { width, height } = metadata;
      if (!width || !height || !Number.isSafeInteger(width) || !Number.isSafeInteger(height))
        throw new LocalFoundationError('LF_ASSET_DECODE_FAILED');
      if (width > limits.maxDimension || height > limits.maxDimension)
        throw new LocalFoundationError('LF_ASSET_DIMENSION_LIMIT');
      if (!Number.isSafeInteger(width * height) || width * height > limits.maxPixels)
        throw new LocalFoundationError('LF_ASSET_PIXEL_LIMIT');
      let raw: Buffer;
      try {
        raw = await sharp(bytes, { limitInputPixels: limits.maxPixels, failOn: 'warning' })
          .toColourspace('srgb').ensureAlpha().raw().toBuffer();
      } catch { throw new LocalFoundationError('LF_ASSET_DECODE_FAILED'); }
      if (raw.length !== width * height * 4) throw new LocalFoundationError('LF_ASSET_DECODE_FAILED');
      const alpha = alphaStatistics(raw);
      assets.push({ id: declaration.id, role: declaration.role, sourceReference: resolved.sourceReference,
        sha256: digest, byteLength: bytes.length, mediaType,
        metadata: { width, height, channels: metadata.channels, hasAlpha: metadata.hasAlpha,
          format: metadata.format!, ...(metadata.orientation ? { orientation: metadata.orientation } : {}) },
        alpha, bytes: new Uint8Array(bytes) });
      diagnostics.push({ code: 'LF_ASSET_VERIFIED', severity: 'info', assetId: declaration.id,
        message: 'Original bytes, declared MIME, integrity and full image decoding passed.' });
    } catch (error) {
      const failure = error instanceof LocalFoundationError ? error : new LocalFoundationError('LF_ASSET_RESOLUTION_FAILED');
      if (declaration.required || ['LF_ASSET_REFERENCE_INVALID', 'LF_ASSET_PATH_ESCAPE',
        'LF_ASSET_SYMLINK_DISALLOWED', 'LF_ASSET_REFERENCE_UNSUPPORTED'].includes(failure.code)) throw failure;
      diagnostics.push({ code: failure.code, severity: 'warning', assetId: declaration.id,
        message: 'Optional asset was omitted: ' + failure.code + '.' });
    }
  }
  return { stage: 'S01', status: 'PASS', context: structuredClone(validated.identity), assets, diagnostics };
}
