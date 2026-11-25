import { GeminiGenerationProvider } from './generation-gemini';
import { GroqGenerationProvider, type GroqGenerationConfig } from './generation-groq';
import type { GeminiControlScriptConfig } from './control-script-gemini';
import type { GenerationPromptProvider } from '../src/generation-preparation/adaptive-compiler';
import { GenerationError } from '../src/generation-preparation/generation-spec';

export type GenerationProviderConfig = ({ provider?: 'groq' } & GroqGenerationConfig)
  | ({ provider: 'gemini' } & Pick<GeminiControlScriptConfig, 'apiKey' | 'model' | 'timeoutMs' | 'fetch'>);

/** Capability configuration is injected; Groq is the default. No env reads, routing or fallback. */
export function generationProvider(config: GenerationProviderConfig): GenerationPromptProvider {
  if (config.provider === undefined || config.provider === 'groq') return new GroqGenerationProvider(config);
  if (config.provider === 'gemini') return new GeminiGenerationProvider(config);
  throw new GenerationError('GEN_PROVIDER_UNSUPPORTED');
}
