import type { components } from '../../../contracts/generated/public';

export class AppError extends Error {
  constructor(public status: number, public code: string, message: string,
    public details: Record<string, unknown> = {}) { super(message); }
}

export function errorDto(error: AppError, requestId: string): components['schemas']['Error'] {
  return { code: error.code, message: error.message, details: error.details, requestId };
}
