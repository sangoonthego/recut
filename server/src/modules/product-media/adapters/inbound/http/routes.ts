import type { FastifyInstance, FastifyRequest } from 'fastify';
import multipart from '@fastify/multipart';
import { validateContract } from '../../../../../../../contracts/runtime';
import { send } from '../../../../../app/server/http';
import { AppError } from '../../../../../shared/errors';
import { ProductMediaError } from '../../../domain/errors';
import { MAX_MEDIA_BYTES, isProductMediaRole, type Money, type ProductMediaRole } from '../../../domain/model';
import type {
  ProductCommercialView, ProductMediaService, ProductMediaView,
} from '../../../application/use-cases/product-media-service';

/** Non-file multipart allowance above the 10 MiB image; the upload route alone uses this per-route body limit. */
const UPLOAD_OVERHEAD_BYTES = 64 * 1024;
const UPLOAD_BODY_LIMIT = MAX_MEDIA_BYTES + UPLOAD_OVERHEAD_BYTES;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

/** Malformed identifiers are indistinguishable from missing resources. */
function resourceId(value: string): string {
  if (!UUID_PATTERN.test(value)) throw new AppError(404, 'NOT_FOUND', 'Resource not found.');
  return value;
}

function toAppError(error: ProductMediaError): AppError {
  switch (error.code) {
    case 'NOT_FOUND': return new AppError(404, 'NOT_FOUND', 'Resource not found.');
    case 'IDEMPOTENCY_KEY_REQUIRED': return new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Supply a valid Idempotency-Key.');
    case 'VALIDATION_ERROR': return new AppError(422, 'VALIDATION_ERROR', error.message, error.details);
    case 'MEDIA_LIMIT_REACHED': return new AppError(409, 'MEDIA_LIMIT_REACHED', error.message, error.details);
    case 'MEDIA_IN_USE': return new AppError(409, 'MEDIA_IN_USE', error.message, error.details);
    case 'IDEMPOTENCY_CONFLICT': return new AppError(409, 'IDEMPOTENCY_CONFLICT', error.message, error.details);
    case 'MEDIA_TOO_LARGE': return new AppError(413, 'MEDIA_TOO_LARGE', error.message, error.details);
    case 'UNSUPPORTED_MEDIA_TYPE': return new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', error.message, error.details);
    case 'STORAGE_UNAVAILABLE': return new AppError(503, 'STORAGE_UNAVAILABLE', error.message, {}, true);
    case 'INTEGRITY_FAILED': return new AppError(500, 'ASSET_INTEGRITY_FAILED', 'Asset content failed integrity verification.');
  }
}

async function command<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    if (error instanceof ProductMediaError) throw toAppError(error);
    throw error;
  }
}

/** Maps multipart parser failures to the repo's error shape. Unknown parser failures are client errors. */
function multipartError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
  if (code === 'FST_REQ_FILE_TOO_LARGE') return new AppError(413, 'MEDIA_TOO_LARGE', 'Image must be 10 MiB or smaller.');
  if (code === 'FST_INVALID_MULTIPART_CONTENT_TYPE') return new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Upload multipart/form-data.');
  if (['FST_PARTS_LIMIT', 'FST_FILES_LIMIT', 'FST_FIELDS_LIMIT', 'FST_PROTO_VIOLATION'].includes(code)) {
    return new AppError(422, 'VALIDATION_ERROR', 'Upload exactly one file field named file and an optional role.');
  }
  return new AppError(400, 'INVALID_MULTIPART', 'Invalid multipart body.');
}

/**
 * Checks that need no body: content type, declared length and the Idempotency-Key header run before parsing.
 * Declared async: a synchronous Fastify hook that returns undefined never calls done and hangs the request.
 */
async function assertUploadPreconditions(request: FastifyRequest): Promise<void> {
  if (request.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase() !== 'multipart/form-data') {
    throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Upload multipart/form-data with a file field.');
  }
  const declared = Number(request.headers['content-length'] ?? 0);
  if (declared > UPLOAD_BODY_LIMIT) throw new AppError(413, 'MEDIA_TOO_LARGE', 'Image must be 10 MiB or smaller.');
  const key = request.headers['idempotency-key'];
  if (typeof key !== 'string' || !KEY_PATTERN.test(key)) {
    throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Supply a valid Idempotency-Key.');
  }
}

interface UploadParts {
  readonly bytes: Buffer;
  readonly role: ProductMediaRole | undefined;
  readonly filename: string | undefined;
}

async function readUpload(request: FastifyRequest): Promise<UploadParts> {
  let bytes: Buffer | undefined;
  let role: string | undefined;
  let filename: string | undefined;
  try {
    for await (const part of request.parts()) {
      if (part.type === 'file') {
        if (part.fieldname !== 'file' || bytes !== undefined) {
          throw new AppError(422, 'VALIDATION_ERROR', 'Upload exactly one file field named file.');
        }
        filename = part.filename;
        bytes = await part.toBuffer();
      } else if (part.fieldname === 'role' && role === undefined) {
        role = String(part.value);
      } else {
        throw new AppError(422, 'VALIDATION_ERROR', 'Unexpected multipart field.');
      }
    }
  } catch (error) {
    throw multipartError(error);
  }
  if (bytes === undefined) throw new AppError(422, 'VALIDATION_ERROR', 'File field is required.');
  if (role !== undefined && !isProductMediaRole(role)) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Role must be hero, gallery, demo or extra_upload.');
  }
  return { bytes, role: role as ProductMediaRole | undefined, filename };
}

function commercialDto(view: ProductCommercialView) {
  const price: Money | undefined = view.price;
  return {
    projectId: view.projectId,
    productId: view.productId,
    ...(price === undefined ? {} : { price: { amount: price.amount, currency: price.currency } }),
    updatedAt: view.updatedAt.toISOString(),
  };
}

function mediaDto(view: ProductMediaView) {
  return {
    id: view.id,
    projectId: view.projectId,
    productId: view.productId,
    role: view.role,
    mediaType: view.mediaType,
    sizeBytes: view.sizeBytes,
    sha256: view.sha256,
    width: view.width,
    height: view.height,
    ...(view.originalFilename === null ? {} : { originalFilename: view.originalFilename }),
    createdAt: view.createdAt.toISOString(),
  };
}

/**
 * The seven product price and media operations. Multipart is registered inside this encapsulated plugin only, so
 * no other route parses multipart and the global 64 KiB JSON limit is unchanged for every other route.
 */
export function registerProductMediaRoutes(app: FastifyInstance, service: ProductMediaService): void {
  app.register(async (app) => {
    await app.register(multipart, {
      limits: { files: 1, fileSize: MAX_MEDIA_BYTES, fields: 2, fieldSize: 64, parts: 4 },
    });

    app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/product-commercial', async (request, reply) => {
      const view = await command(() => service.getCommercial(request.ownerUserId, resourceId(request.params.projectId)));
      return send(reply, 200, 'ProductCommercial', commercialDto(view));
    });

    app.put<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/product-commercial', async (request, reply) => {
      validateContract('ProductCommercialInput', request.body);
      const input = request.body as { price?: Money };
      const view = await command(() => service.putCommercial(request.ownerUserId, resourceId(request.params.projectId), input));
      return send(reply, 200, 'ProductCommercial', commercialDto(view));
    });

    app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/product-media', async (request, reply) => {
      const views = await command(() => service.listMedia(request.ownerUserId, resourceId(request.params.projectId)));
      return send(reply, 200, 'ProductMediaList', { items: views.map(mediaDto) });
    });

    app.post<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/product-media',
      { bodyLimit: UPLOAD_BODY_LIMIT, onRequest: [assertUploadPreconditions] },
      async (request, reply) => {
        const projectId = resourceId(request.params.projectId);
        const key = String(request.headers['idempotency-key']);
        const upload = await readUpload(request);
        const result = await command(() => service.upload(request.ownerUserId, projectId, {
          idempotencyKey: key,
          bytes: upload.bytes,
          role: upload.role,
          originalFilename: upload.filename,
        }));
        return send(reply, 201, 'ProductMedia', mediaDto(result.media));
      });

    app.get<{ Params: { mediaId: string } }>('/api/v1/product-media/:mediaId/content', async (request, reply) => {
      const { media, bytes } = await command(() => service.getContent(request.ownerUserId, resourceId(request.params.mediaId)));
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.code(200).type(media.mediaType).send(bytes);
    });

    app.get<{ Params: { assetId: string } }>('/api/v1/assets/:assetId/content', async (request, reply) => {
      const { media, bytes } = await command(() => service.getAssetContent(request.ownerUserId, resourceId(request.params.assetId)));
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      reply.header('X-Content-SHA256', media.sha256);
      reply.header('ETag', `"sha256-${media.sha256}"`);
      reply.header('Content-Length', bytes.byteLength);
      return reply.code(200).type(media.mediaType).send(bytes);
    });

    app.put<{ Params: { mediaId: string } }>('/api/v1/product-media/:mediaId/role', async (request, reply) => {
      validateContract('ProductMediaRoleRequest', request.body);
      const role = (request.body as { role: ProductMediaRole }).role;
      const view = await command(() => service.setRole(request.ownerUserId, resourceId(request.params.mediaId), role));
      return send(reply, 200, 'ProductMedia', mediaDto(view));
    });

    app.delete<{ Params: { mediaId: string } }>('/api/v1/product-media/:mediaId', async (request, reply) => {
      await command(() => service.delete(request.ownerUserId, resourceId(request.params.mediaId)));
      return reply.code(204).send();
    });
  });
}
