import { ControlScriptError, DeterministicControlScriptProvider, type ControlScriptProvider } from '../capabilities/control-script-generation';
import { OpenAiControlScriptProvider, type OpenAiControlScriptConfig } from './control-script-openai';

export type ControlScriptProviderConfig = { provider: 'fake' } | ({ provider: 'openai' } & OpenAiControlScriptConfig);

/** BE supplies explicit configuration later. No environment reads, workflow wiring or fallback. */
export function controlScriptProvider(config: ControlScriptProviderConfig = { provider: 'fake' }): ControlScriptProvider {
  if (config.provider === 'fake') return new DeterministicControlScriptProvider();
  if (config.provider === 'openai') return new OpenAiControlScriptProvider(config);
  throw new ControlScriptError('provider-configuration', 'Unsupported Control Script provider.');
}
