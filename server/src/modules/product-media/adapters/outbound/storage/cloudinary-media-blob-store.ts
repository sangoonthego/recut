import { v2 as cloudinary } from 'cloudinary';
import { MediaBlobNotFoundError, type MediaBlobStore, type StoredBlob } from '../../../application/ports/media-blob-store';
import { ProductMediaError } from '../../../domain/errors';
import { MAX_MEDIA_BYTES } from '../../../domain/model';

export interface CloudinaryUploadOptions {
  readonly resource_type: 'image';
  readonly type: 'authenticated';
  readonly overwrite: false;
  readonly public_id: string;
  /** SDK request timeout in milliseconds. */
  readonly timeout: number;
}

export interface CloudinaryPrivateDownloadOptions {
  readonly resource_type: 'image';
  readonly type: 'authenticated';
  readonly expires_at: number;
}

export interface CloudinaryDestroyOptions {
  readonly resource_type: 'image';
  readonly type: 'authenticated';
  readonly invalidate: true;
  /** SDK request timeout in milliseconds. */
  readonly timeout: number;
}

export interface CloudinaryUploadResult {
  readonly public_id: string;
  readonly bytes: number;
  readonly format?: string;
  readonly version?: number;
}

export interface CloudinaryClient {
  uploadStream(options: CloudinaryUploadOptions, bytes: Buffer): Promise<CloudinaryUploadResult>;
  privateDownloadUrl(publicId: string, format: string, options: CloudinaryPrivateDownloadOptions): string;
  destroy(publicId: string, options: CloudinaryDestroyOptions): Promise<{ result?: string }>;
}

export interface CloudinaryMediaBlobStoreOptions {
  readonly cloudName: string;
  readonly apiKey: string;
  readonly apiSecret: string;
  readonly environment?: string;
  readonly signedUrlTtlSeconds?: number;
  readonly client?: CloudinaryClient;
  /** The signal aborts the request (and body read) after `downloadTimeoutMs`. */
  readonly fetchBytes?: (url: string, init: { readonly signal: AbortSignal }) => Promise<{ status: number; bytes: Buffer }>;
  readonly now?: () => Date;
  readonly uploadTimeoutMs?: number;
  readonly destroyTimeoutMs?: number;
  readonly downloadTimeoutMs?: number;
}

const DEFAULT_SIGNED_URL_TTL_SECONDS = 60;
export const DEFAULT_UPLOAD_TIMEOUT_MS = 30_000;
export const DEFAULT_DESTROY_TIMEOUT_MS = 30_000;
export const DEFAULT_DOWNLOAD_TIMEOUT_MS = 15_000;

function mediaTypeToFormat(mediaType?: string): string | undefined {
  switch (mediaType) {
    case 'image/png':
      return 'png';
    case 'image/jpeg':
      return 'jpg';
    case 'image/webp':
      return 'webp';
    default:
      return undefined;
  }
}

function sanitizeSecretMessage(raw: string, apiSecret: string): string {
  let sanitized = raw;
  if (apiSecret.length > 0) {
    sanitized = sanitized.split(apiSecret).join('[REDACTED]');
  }
  sanitized = sanitized.replace(/https?:\/\/[^\s)]+/gi, '[REDACTED_URL]');
  sanitized = sanitized.replace(/(api_secret|signature)=[^&\s]+/gi, '$1=[REDACTED]');
  return sanitized;
}

function extractHttpCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const record = error as Record<string, unknown>;
  if (typeof record.http_code === 'number') return record.http_code;
  if (record.error && typeof record.error === 'object') {
    const inner = record.error as Record<string, unknown>;
    if (typeof inner.http_code === 'number') return inner.http_code;
  }
  return undefined;
}

/** SDK timeouts are `{ name: 'TimeoutError', http_code: 499 }`; fetch aborts are `TimeoutError` or `AbortError`. */
function isTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as Record<string, unknown>;
  const inner = record.error && typeof record.error === 'object' ? record.error as Record<string, unknown> : undefined;
  return [record.name, inner?.name].some(name => name === 'TimeoutError' || name === 'AbortError')
    || extractHttpCode(error) === 499;
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    if (typeof record.message === 'string') return record.message;
    if (record.error && typeof record.error === 'object') {
      const inner = record.error as Record<string, unknown>;
      if (typeof inner.message === 'string') return inner.message;
    }
  }
  return 'Cloudinary request failed.';
}

function createDefaultCloudinaryClient(credentials: {
  readonly cloudName: string;
  readonly apiKey: string;
  readonly apiSecret: string;
}): CloudinaryClient {
  const sdkAuth = {
    cloud_name: credentials.cloudName,
    api_key: credentials.apiKey,
    api_secret: credentials.apiSecret,
    secure: true,
  };
  cloudinary.config(sdkAuth);

  return {
    uploadStream(options: CloudinaryUploadOptions, bytes: Buffer): Promise<CloudinaryUploadResult> {
      return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { ...options, ...sdkAuth },
          (error, result) => {
            if (error || !result) {
              reject(error ?? new Error('Cloudinary upload returned no result.'));
              return;
            }
            resolve({
              public_id: result.public_id,
              bytes: result.bytes,
              format: result.format,
              version: result.version,
            });
          },
        );
        stream.on('error', reject);
        stream.end(bytes);
      });
    },
    privateDownloadUrl(publicId: string, format: string, options: CloudinaryPrivateDownloadOptions): string {
      return cloudinary.utils.private_download_url(publicId, format, {
        ...options,
        ...sdkAuth,
      });
    },
    async destroy(publicId: string, options: CloudinaryDestroyOptions): Promise<{ result?: string }> {
      const response = await cloudinary.uploader.destroy(publicId, {
        ...options,
        ...sdkAuth,
      }) as { result?: string } | undefined;
      return { result: response?.result };
    },
  };
}

async function defaultFetchBytes(url: string, init: { readonly signal: AbortSignal }): Promise<{ status: number; bytes: Buffer }> {
  const response = await fetch(url, { signal: init.signal });
  const arrayBuffer = await response.arrayBuffer();
  return {
    status: response.status,
    bytes: Buffer.from(arrayBuffer),
  };
}

/**
 * Private (type: "authenticated") Cloudinary adapter for MediaBlobStore.
 * Uploads use upload_stream without eager transformations, reads proxy bytes server-side via a short-lived
 * signed download URL, and deletes destroy the authenticated asset with CDN invalidation.
 */
export class CloudinaryMediaBlobStore implements MediaBlobStore {
  private readonly apiSecret: string;
  private readonly environment: string;
  private readonly signedUrlTtlSeconds: number;
  private readonly client: CloudinaryClient;
  private readonly fetchBytes: NonNullable<CloudinaryMediaBlobStoreOptions['fetchBytes']>;
  private readonly now: () => Date;
  private readonly uploadTimeoutMs: number;
  private readonly destroyTimeoutMs: number;
  private readonly downloadTimeoutMs: number;

  constructor(options: CloudinaryMediaBlobStoreOptions) {
    this.apiSecret = options.apiSecret;
    const envSegment = options.environment?.trim();
    this.environment = envSegment && envSegment.length > 0 ? envSegment : 'dev';
    this.signedUrlTtlSeconds = options.signedUrlTtlSeconds ?? DEFAULT_SIGNED_URL_TTL_SECONDS;
    this.client = options.client ?? createDefaultCloudinaryClient({
      cloudName: options.cloudName,
      apiKey: options.apiKey,
      apiSecret: options.apiSecret,
    });
    this.fetchBytes = options.fetchBytes ?? defaultFetchBytes;
    this.now = options.now ?? (() => new Date());
    this.uploadTimeoutMs = options.uploadTimeoutMs ?? DEFAULT_UPLOAD_TIMEOUT_MS;
    this.destroyTimeoutMs = options.destroyTimeoutMs ?? DEFAULT_DESTROY_TIMEOUT_MS;
    this.downloadTimeoutMs = options.downloadTimeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS;
  }

  async put(key: string, bytes: Buffer, mediaType: string): Promise<StoredBlob> {
    const publicId = this.resolvePublicId(key);

    try {
      const result = await this.client.uploadStream(
        {
          resource_type: 'image',
          type: 'authenticated',
          overwrite: false,
          public_id: publicId,
          timeout: this.uploadTimeoutMs,
        },
        bytes,
      );
      return {
        key,
        sizeBytes: typeof result.bytes === 'number' ? result.bytes : bytes.byteLength,
        mediaType,
        publicId: result.public_id || publicId,
        ...(typeof result.version === 'number' ? { version: result.version } : {}),
      };
    } catch (error) {
      throw this.mapUploadError(error);
    }
  }

  async get(key: string, mediaType: string): Promise<Buffer> {
    const publicId = this.resolvePublicId(key);
    const format = mediaTypeToFormat(mediaType);
    if (format === undefined) {
      // The service always passes the stored mediaType; reaching this is a caller bug, not a storage failure.
      throw new Error('CloudinaryMediaBlobStore.get requires a supported mediaType (image/png, image/jpeg or image/webp).');
    }
    const expiresAt = Math.floor(this.now().getTime() / 1000) + this.signedUrlTtlSeconds;

    let signedUrl: string;
    try {
      signedUrl = this.client.privateDownloadUrl(publicId, format, {
        resource_type: 'image',
        type: 'authenticated',
        expires_at: expiresAt,
      });
    } catch (error) {
      throw this.sanitizeError('Cloudinary signed URL generation failed', error);
    }

    let response: { status: number; bytes: Buffer };
    const signal = AbortSignal.timeout(this.downloadTimeoutMs);
    try {
      response = await this.fetchBytes(signedUrl, { signal });
    } catch (error) {
      if (signal.aborted || isTimeoutError(error)) throw new Error('Cloudinary private download timed out.');
      throw this.sanitizeError('Cloudinary private download failed', error);
    }

    if (response.status === 404) {
      throw new MediaBlobNotFoundError(key);
    }
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Cloudinary private download failed with status ${response.status}.`);
    }
    return response.bytes;
  }

  async delete(key: string): Promise<void> {
    const publicId = this.resolvePublicId(key);
    let response: { result?: string };
    try {
      response = await this.client.destroy(publicId, {
        resource_type: 'image',
        type: 'authenticated',
        invalidate: true,
        timeout: this.destroyTimeoutMs,
      });
    } catch (error) {
      if (extractHttpCode(error) === 404) {
        return;
      }
      if (isTimeoutError(error)) throw new Error('Cloudinary destroy timed out.');
      throw this.sanitizeError('Cloudinary destroy failed', error);
    }

    if (response.result === 'ok' || response.result === 'not found') {
      return;
    }
    throw new Error('Cloudinary destroy did not confirm deletion.');
  }

  private resolvePublicId(key: string): string {
    const trimmed = key.trim().replace(/^\/+/, '');
    if (trimmed.startsWith('recut/')) {
      return trimmed;
    }
    return `recut/${this.environment}/${trimmed}`;
  }

  private mapUploadError(error: unknown): Error {
    if (error instanceof ProductMediaError) {
      return error;
    }
    const httpCode = extractHttpCode(error);
    const rawMessage = extractErrorMessage(error);
    if (httpCode === 413 || /file size too large|maximum is/i.test(rawMessage)) {
      return new ProductMediaError('MEDIA_TOO_LARGE', 'Image exceeds the storage size limit.', {
        limitBytes: MAX_MEDIA_BYTES,
      });
    }
    if (httpCode === 415 || /invalid image|unsupported.*format|corrupt/i.test(rawMessage)) {
      return new ProductMediaError('UNSUPPORTED_MEDIA_TYPE', 'Upload a readable PNG, JPEG or WebP image.');
    }
    if (isTimeoutError(error)) return new Error('Cloudinary upload timed out.');
    return this.sanitizeError('Cloudinary upload failed', error);
  }

  private sanitizeError(prefix: string, error: unknown): Error {
    const message = sanitizeSecretMessage(extractErrorMessage(error), this.apiSecret);
    return new Error(`${prefix}: ${message}`);
  }
}
