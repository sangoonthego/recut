import type { components } from '../../../contracts/generated/public';

export type ApiErrorDto = components['schemas']['Error'];

export type TransportErrorCode =
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'REQUEST_ABORTED'
  | 'BAD_RESPONSE'
  | 'INVALID_JSON_RESPONSE'
  | 'EMPTY_ERROR_RESPONSE'
  | 'SERVER_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export interface PublicApiErrorInit {
  code: string;
  status?: number;
  message?: string;
  retryable?: boolean;
  requestId?: string;
  details?: unknown;
  cause?: unknown;
}

/** Normalized application failure. Its message is diagnostic only and is never UI copy. */
export class PublicApiError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly retryable: boolean;
  readonly requestId?: string;
  readonly details?: unknown;
  readonly cause?: unknown;

  constructor({
    code,
    status,
    message = 'The request could not be completed.',
    retryable = false,
    requestId,
    details,
    cause,
  }: PublicApiErrorInit) {
    super(message);
    this.name = 'PublicApiError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.requestId = requestId;
    this.details = details;
    this.cause = cause;
  }
}

const retryableStatus = (status: number | undefined) =>
  status === 408 || status === 429 || (typeof status === 'number' && status >= 500);

export function isApiErrorDto(value: unknown): value is ApiErrorDto {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.code === 'string' && candidate.code.length > 0
    && typeof candidate.message === 'string' && candidate.message.length > 0
    && typeof candidate.requestId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(candidate.requestId)
    && Boolean(candidate.details)
    && typeof candidate.details === 'object'
    && !Array.isArray(candidate.details)
    && (candidate.retryable === undefined || typeof candidate.retryable === 'boolean');
}

export function publicApiErrorFromDto(status: number, payload: ApiErrorDto, requestId?: string) {
  return new PublicApiError({
    code: payload.code,
    status,
    message: payload.message,
    retryable: payload.retryable ?? retryableStatus(status),
    requestId: payload.requestId || requestId,
    details: payload.details,
  });
}

function errorLike(value: unknown): value is { name?: unknown; code?: unknown; message?: unknown; requestId?: unknown; retryable?: unknown; details?: unknown } {
  return Boolean(value) && typeof value === 'object';
}

export function normalizeUnknownError(error: unknown): PublicApiError {
  if (error instanceof PublicApiError) return error;
  if (isApiErrorDto(error)) return publicApiErrorFromDto(500, error);
  if (errorLike(error) && typeof error.code === 'string') {
    return new PublicApiError({
      code: error.code,
      message: typeof error.message === 'string' ? error.message : undefined,
      retryable: error.retryable === true,
      requestId: typeof error.requestId === 'string' ? error.requestId : undefined,
      details: error.details,
      cause: error,
    });
  }
  return new PublicApiError({ code: 'INTERNAL_ERROR', cause: error });
}
