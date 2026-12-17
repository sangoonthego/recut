export type ProductMediaErrorCode =
  | 'NOT_FOUND'
  | 'IDEMPOTENCY_KEY_REQUIRED'
  | 'VALIDATION_ERROR'
  | 'MEDIA_LIMIT_REACHED'
  | 'MEDIA_IN_USE'
  | 'IDEMPOTENCY_CONFLICT'
  | 'MEDIA_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'STORAGE_UNAVAILABLE'
  | 'INTEGRITY_FAILED';

/** Domain/application failure. HTTP status mapping lives in the inbound adapter. */
export class ProductMediaError extends Error {
  constructor(
    readonly code: ProductMediaErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ProductMediaError';
  }
}
