import sharp from 'sharp';
import type { ImageDiagnosticResult } from './types';

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const raster = (bytes: Buffer) => sharp(bytes, { limitInputPixels: 16_777_216, failOn: 'warning' });

export async function imageDiagnostics(bytes: Buffer, expected: { imageId: string; width: number; height: number }): Promise<ImageDiagnosticResult> {
  if (!bytes.subarray(0, 8).equals(pngSignature)) throw new Error('Invalid PNG signature');
  const image = raster(bytes);
  const meta = await image.metadata();
  if (meta.format !== 'png' || meta.width !== expected.width || meta.height !== expected.height) {
    throw new Error('Unexpected PNG format or dimensions');
  }
  const { data, info } = await image.flatten({ background: '#ffffff' }).greyscale().raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 1 || data.length !== expected.width * expected.height || !data.length) throw new Error('Invalid decoded pixel data');
  let sum = 0;
  let squares = 0;
  for (const pixel of data) {
    sum += pixel;
    squares += pixel * pixel;
  }
  const mean = sum / data.length;
  const stdDev = Math.sqrt(Math.max(0, squares / data.length - mean ** 2));
  const thumbnail = await sharp(data, { raw: info }).resize(9, 8, { fit: 'fill' }).greyscale().raw().toBuffer();
  let hash = 0n;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const offset = row * 9 + col;
      hash = (hash << 1n) | BigInt(thumbnail[offset] > thumbnail[offset + 1]);
    }
  }
  return { ...expected, format: 'png', bytes: bytes.length, dHash64: hash.toString(16).padStart(16, '0'),
    meanLuminance: mean, luminanceStdDev: stdDev, nearUniform: stdDev < 2 };
}

export function perceptualDistance(left: string, right: string): number {
  let differingBits = BigInt('0x' + left) ^ BigInt('0x' + right);
  let distance = 0;
  while (differingBits) {
    differingBits &= differingBits - 1n;
    distance++;
  }
  return distance;
}

export async function reviewerPng(bytes: Buffer): Promise<Buffer> {
  // Decode to pixels before encoding so no source PNG chunk can be carried over.
  const { data, info } = await raster(bytes).autoOrient().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  return sharp(data, { raw: info }).png().toBuffer();
}
