import { ControlScriptError, DeterministicControlScriptProvider, type ControlScriptProvider } from '../capabilities/control-script-generation';
import { OpenAiControlScriptProvider, type OpenAiControlScriptConfig } from './control-script-openai';
import { GeminiControlScriptProvider, type GeminiControlScriptConfig } from './control-script-gemini';

export type ControlScriptProviderConfig = { provider: 'fake' } | ({ provider: 'openai' } & OpenAiControlScriptConfig)
  | ({ provider: 'gemini' } & GeminiControlScriptConfig);

/** BE supplies explicit configuration later. No environment reads, workflow wiring or fallback. */
export function controlScriptProvider(config: ControlScriptProviderConfig = { provider: 'fake' }): ControlScriptProvider {
  if (config.provider === 'fake') return new DeterministicControlScriptProvider();
  if (config.provider === 'openai') return new OpenAiControlScriptProvider(config);
  if (config.provider === 'gemini') return new GeminiControlScriptProvider(config);
  throw new ControlScriptError('provider-configuration', 'Unsupported Control Script provider.');
}
