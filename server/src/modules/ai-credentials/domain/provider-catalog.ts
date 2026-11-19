import { AI_PROVIDER_IDS, type AiProviderId } from './provider-id';

export type AiProviderStep = 'product_profile' | 'creative_angle' | 'control_script';

export const AI_PROVIDER_LABELS: Readonly<Record<AiProviderId, string>> = Object.freeze({
  xkiro: 'xkiro (Qwen)',
  groq: 'Groq',
  openai: 'OpenAI',
  gemini: 'Gemini',
});

export function providerLabel(provider: AiProviderId): string {
  return AI_PROVIDER_LABELS[provider];
}

function providersForStep(step: AiProviderStep, mode: string | undefined): readonly AiProviderId[] {
  const normalized = mode?.trim().toLowerCase() || 'fake';
  if (normalized === 'qwen') return ['xkiro'];
  if (normalized === 'groq') return ['groq'];
  if (normalized === 'auto') return ['xkiro', 'groq'];
  if (step === 'product_profile' && normalized === 'openai') return ['openai'];
  if (step === 'control_script' && normalized === 'gemini') return ['gemini'];
  return [];
}

export function resolveProviderUsage(
  env: Readonly<Record<string, string | undefined>>,
): Readonly<Record<AiProviderId, readonly AiProviderStep[]>> {
  const usage: Record<AiProviderId, AiProviderStep[]> = {
    xkiro: [],
    groq: [],
    openai: [],
    gemini: [],
  };

  const steps: ReadonlyArray<readonly [AiProviderStep, string | undefined]> = [
    ['product_profile', env.RECUT_AI_PROVIDER],
    ['creative_angle', env.RECUT_ANGLE_PROVIDER],
    ['control_script', env.RECUT_SCRIPT_PROVIDER],
  ];

  for (const [step, mode] of steps) {
    for (const provider of providersForStep(step, mode)) {
      if (!usage[provider].includes(step)) {
        usage[provider].push(step);
      }
    }
  }

  return Object.freeze(
    Object.fromEntries(
      AI_PROVIDER_IDS.map((provider) => [provider, Object.freeze(usage[provider])] as const),
    ) as Record<AiProviderId, readonly AiProviderStep[]>,
  );
}
