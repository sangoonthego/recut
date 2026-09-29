import type { components } from '../../../contracts/generated/public';

export class AppError extends Error {
  constructor(public status: number, public code: string, message: string,
    /** Internal diagnostics only. These details never cross the public HTTP boundary. */
    public details: Record<string, unknown> = {},
    public retryable = status === 408 || status === 429 || status >= 500) {
    super(message);
    this.name = 'AppError';
  }
}

export function errorDto(error: AppError, requestId: string): components['schemas']['Error'] {
  return { code: error.code, message: error.message, details: {}, requestId, retryable: error.retryable };
}
