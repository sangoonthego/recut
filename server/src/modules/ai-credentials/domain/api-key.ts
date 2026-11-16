import { InvalidCredentialInputError } from './errors';
import { isAiProviderId, type AiProviderId } from './provider-id';

const API_KEY_MIN_LENGTH = 8;
const API_KEY_MAX_LENGTH = 512;
const REASON_MAX_LENGTH = 500;
const PRINTABLE_ASCII_NO_SPACE = /^[\x21-\x7E]+$/;

export function validateProviderId(value: unknown): AiProviderId {
  if (!isAiProviderId(value)) {
    throw new InvalidCredentialInputError('Unsupported AI provider.');
  }
  return value;
}

export function validateApiKey(value: unknown): string {
  if (
    typeof value !== 'string'
    || value.length < API_KEY_MIN_LENGTH
    || value.length > API_KEY_MAX_LENGTH
    || !PRINTABLE_ASCII_NO_SPACE.test(value)
  ) {
    throw new InvalidCredentialInputError('API key must be 8 to 512 printable ASCII characters without whitespace.');
  }
  return value;
}

export function last4Of(apiKey: string): string {
  const validated = validateApiKey(apiKey);
  return validated.slice(-4);
}

export function validateReason(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || value.length < 1 || value.length > REASON_MAX_LENGTH) {
    throw new InvalidCredentialInputError('Reason must be 1 to 500 characters when provided.');
  }
  return value;
}

export function validateActorUserId(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new InvalidCredentialInputError('Actor user ID must be a non-empty string.');
  }
  return value;
}
