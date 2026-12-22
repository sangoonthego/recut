import { createHash } from 'node:crypto';
import sharp from 'sharp';
import type { CpuImageDiagnostics } from './types';

/**
 * Pure buffer-based deterministic CPU visual integrity checks using sharp.
 * Zero filesystem I/O, zero GPU dependencies, zero network calls.
 */
export async function runCpuImageDiagnostics(input: {
  readonly bytes: Buffer | Uint8Array;
  readonly expectedSha256: string;
  readonly expectedWidth: number;
  readonly expectedHeight: number;
}): Promise<CpuImageDiagnostics> {
  const start = Date.now();
  const buf = Buffer.isBuffer(input.bytes) ? input.bytes : Buffer.from(input.bytes);
  const sha256 = createHash('sha256').update(buf).digest('hex');

  try {
    const img = sharp(buf);
    const meta = await img.metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    const stats = await img.stats();

    const rgbChannels = stats.channels.slice(0, 3);
    const channelStdDevMean =
      rgbChannels.length > 0
        ? Number((rgbChannels.reduce((acc, ch) => acc + ch.stdev, 0) / rgbChannels.length).toFixed(2))
        : 0;

    // Downsample to 256x256 grayscale for fast deterministic clipping + Laplacian edge-energy proxy
    const grayRaw = await sharp(buf)
      .resize(256, 256, { fit: 'fill' })
      .greyscale()
      .raw()
      .toBuffer();

    const n = grayRaw.length;
    let clippedHighlights = 0;
    let clippedShadows = 0;
    for (let i = 0; i < n; i += 1) {
      const v = grayRaw[i];
      if (v >= 253) clippedHighlights += 1;
      else if (v <= 2) clippedShadows += 1;
    }

    // 4-neighbor Laplacian variance over interior pixels
    let lapSum = 0;
    let lapSqSum = 0;
    let lapCount = 0;
    for (let y = 1; y < 255; y += 1) {
      const row = y * 256;
      for (let x = 1; x < 255; x += 1) {
        const idx = row + x;
        const lap =
          -4 * grayRaw[idx]
          + grayRaw[idx - 1]
          + grayRaw[idx + 1]
          + grayRaw[idx - 256]
          + grayRaw[idx + 256];
        lapSum += lap;
        lapSqSum += lap * lap;
        lapCount += 1;
      }
    }
    const lapMean = lapCount > 0 ? lapSum / lapCount : 0;
    const edgeEnergyScore =
      lapCount > 0 ? Number((lapSqSum / lapCount - lapMean * lapMean).toFixed(2)) : 0;

    const likelyBlankOrCorrupt =
      width === 0 || height === 0 || channelStdDevMean < 3.0 || edgeEnergyScore < 5.0;

    return {
      validImage: width > 0 && height > 0,
      format: meta.format ?? null,
      width,
      height,
      expectedWidth: input.expectedWidth,
      expectedHeight: input.expectedHeight,
      dimensionsMatch: width === input.expectedWidth && height === input.expectedHeight,
      byteLength: buf.length,
      sha256,
      sha256MatchesExpected: sha256 === input.expectedSha256,
      channelStdDevMean,
      clippedHighlightRatio: Number((clippedHighlights / Math.max(1, n)).toFixed(4)),
      clippedShadowRatio: Number((clippedShadows / Math.max(1, n)).toFixed(4)),
      edgeEnergyScore,
      likelyBlankOrCorrupt,
      elapsedMs: Math.max(0, Date.now() - start),
    };
  } catch {
    return {
      validImage: false,
      format: null,
      width: 0,
      height: 0,
      expectedWidth: input.expectedWidth,
      expectedHeight: input.expectedHeight,
      dimensionsMatch: false,
      byteLength: buf.length,
      sha256,
      sha256MatchesExpected: sha256 === input.expectedSha256,
      channelStdDevMean: 0,
      clippedHighlightRatio: 0,
      clippedShadowRatio: 0,
      edgeEnergyScore: 0,
      likelyBlankOrCorrupt: true,
      elapsedMs: Math.max(0, Date.now() - start),
    };
  }
}
