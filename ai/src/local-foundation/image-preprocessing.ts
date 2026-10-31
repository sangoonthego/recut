import sharp, { type Metadata } from 'sharp';
import { alphaStatistics, DEFAULT_ASSET_LIMITS } from './asset-intake';
import { sha256 } from './context';
import { LocalFoundationError, type Diagnostic, type ImagePreparationOptions,
  type PreparedProductImage, type VerifiedImageAsset } from './types';

const defaults: Readonly<ImagePreparationOptions> = Object.freeze({ width: 720, height: 1280, padding: 64, alphaThreshold: 0 });

/** CPU image geometry only. No background removal, colour correction or image recognition. */
export async function prepareProductImage(asset: VerifiedImageAsset,
  supplied: Partial<ImagePreparationOptions> = {}): Promise<PreparedProductImage> {
  const options = { ...defaults, ...supplied };
  const { width, height, padding, alphaThreshold } = options;
  if (![width, height, padding, alphaThreshold].every(Number.isSafeInteger)
    || width < 1 || height < 1 || width * 16 !== height * 9
    || width > 4096 || height > 4096 || width * height > DEFAULT_ASSET_LIMITS.maxPixels
    || padding < 0 || padding * 2 >= Math.min(width, height) || alphaThreshold < 0 || alphaThreshold > 254)
    throw new LocalFoundationError('LF_IMAGE_OPTIONS_INVALID');
  const source = Buffer.from(asset.bytes);
  if (source.length !== asset.byteLength || sha256(source) !== asset.sha256)
    throw new LocalFoundationError('LF_ASSET_HASH_MISMATCH');
  if (source.length > DEFAULT_ASSET_LIMITS.maxBytes) throw new LocalFoundationError('LF_ASSET_BYTE_LIMIT');
  let decoded: Metadata;
  let raw: Buffer, orientedWidth: number, orientedHeight: number;
  try {
    decoded = await sharp(source, { limitInputPixels: DEFAULT_ASSET_LIMITS.maxPixels, failOn: 'warning' }).metadata();
    if (!decoded.hasAlpha) throw new LocalFoundationError('LF_ALPHA_REQUIRED');
    const result = await sharp(source, { limitInputPixels: DEFAULT_ASSET_LIMITS.maxPixels, failOn: 'warning' })
      .autoOrient().toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    raw = result.data; orientedWidth = result.info.width; orientedHeight = result.info.height;
  } catch (error) {
    if (error instanceof LocalFoundationError) throw error;
    throw new LocalFoundationError('LF_ASSET_DECODE_FAILED');
  }
  const sourceAlpha = alphaStatistics(raw);
  if (sourceAlpha.max === 0) throw new LocalFoundationError('LF_ALPHA_EMPTY');
  if (sourceAlpha.min === 255) throw new LocalFoundationError('LF_ALPHA_OPAQUE');
  if (sourceAlpha.transparentPixels === 0) throw new LocalFoundationError('LF_ALPHA_NOT_USABLE');
  let left = orientedWidth, top = orientedHeight, right = -1, bottom = -1;
  let meaningful = false, faint = 0;
  for (let y = 0; y < orientedHeight; y++) for (let x = 0; x < orientedWidth; x++) {
    const alpha = raw[(y * orientedWidth + x) * 4 + 3];
    meaningful ||= alpha > alphaThreshold;
    if (alpha > 0) {
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
      if (alpha <= alphaThreshold) faint++;
    }
  }
  if (!meaningful) throw new LocalFoundationError('LF_ALPHA_NO_FOREGROUND');
  // Retain ALL nonzero alpha, including faint halos below the caller's inspection threshold.
  const foreground = { left, top, width: right - left + 1, height: bottom - top + 1 };
  const scale = Math.min((width - 2 * padding) / foreground.width, (height - 2 * padding) / foreground.height);
  let product: Buffer, resizedWidth: number, resizedHeight: number;
  try {
    const resized = await sharp(raw, { raw: { width: orientedWidth, height: orientedHeight, channels: 4 } })
      .extract(foreground).resize({ width: width - 2 * padding, height: height - 2 * padding,
        fit: 'inside', kernel: 'lanczos3' }).raw().toBuffer({ resolveWithObject: true });
    product = resized.data; resizedWidth = resized.info.width; resizedHeight = resized.info.height;
  } catch { throw new LocalFoundationError('LF_IMAGE_PREPARATION_FAILED'); }
  const offsetX = Math.floor((width - resizedWidth) / 2), offsetY = Math.floor((height - resizedHeight) / 2);
  const canvas = Buffer.alloc(width * height * 4);
  for (let y = 0; y < resizedHeight; y++)
    product.copy(canvas, ((offsetY + y) * width + offsetX) * 4, y * resizedWidth * 4, (y + 1) * resizedWidth * 4);
  const mask = Buffer.alloc(width * height);
  for (let pixel = 0; pixel < mask.length; pixel++) mask[pixel] = canvas[pixel * 4 + 3];
  let referencePng: Buffer, maskPng: Buffer;
  try {
    referencePng = await sharp(canvas, { raw: { width, height, channels: 4 } })
      .png({ compressionLevel: 9, adaptiveFiltering: false }).toBuffer();
    maskPng = await sharp(mask, { raw: { width, height, channels: 1 } })
      .png({ compressionLevel: 9, adaptiveFiltering: false }).toBuffer();
  } catch { throw new LocalFoundationError('LF_IMAGE_PREPARATION_FAILED'); }
  const diagnostics: Diagnostic[] = [{ code: 'LF_ALPHA_PRESERVED', severity: 'info', assetId: asset.id,
    message: 'All nonzero source alpha was contained without stretching or background removal; colour was rendered to sRGB without corrective edits.' },
  { code: 'LF_VISUAL_REVIEW_REQUIRED', severity: 'warning', assetId: asset.id,
    message: 'Label, cap, silhouette and colour fidelity require visual review; no automated quality score is asserted.' }];
  if (sourceAlpha.partialPixels > 0) diagnostics.push({ code: 'LF_EDGE_REVIEW_REQUIRED', severity: 'warning', assetId: asset.id,
    message: 'Partial alpha and source edge colours were retained. Light halos and premultiplication artifacts require visual review; no speculative correction was applied.' });
  if (faint > 0) diagnostics.push({ code: 'LF_FAINT_ALPHA_RETAINED', severity: 'info', assetId: asset.id,
    message: 'Nonzero alpha below the configured inspection threshold was retained to avoid clipping faint edges.' });
  return { stage: 'S02', status: 'PASS', sourceAssetId: asset.id, sourceSha256: asset.sha256,
    width, height, referencePng: new Uint8Array(referencePng), maskPng: new Uint8Array(maskPng),
    imageSha256: sha256(referencePng), maskSha256: sha256(maskPng),
    transform: { sourceWidth: decoded.width!, sourceHeight: decoded.height!, orientedWidth, orientedHeight,
      foreground, scale, resizedWidth, resizedHeight, offsetX, offsetY, outputWidth: width, outputHeight: height,
      padding, alphaThreshold, orientationApplied: decoded.orientation !== undefined && decoded.orientation !== 1 },
    alpha: alphaStatistics(canvas), diagnostics, tool: { name: 'sharp', version: sharp.versions.sharp } };
}
