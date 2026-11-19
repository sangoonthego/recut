import { InvalidCredentialInputError } from './errors';

export const AI_PROVIDER_IDS = ['xkiro', 'groq', 'openai', 'gemini'] as const;

export type AiProviderId = (typeof AI_PROVIDER_IDS)[number];

export function isAiProviderId(value: unknown): value is AiProviderId {
  return typeof value === 'string' && (AI_PROVIDER_IDS as readonly string[]).includes(value);
}

export function providerIndexOf(provider: AiProviderId): number {
  const index = AI_PROVIDER_IDS.indexOf(provider);
  if (index < 0) {
    throw new InvalidCredentialInputError('Unsupported AI provider.');
  }
  return index;
}
