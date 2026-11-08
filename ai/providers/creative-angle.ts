import { generateCreativeAngles } from '../capabilities/creative-angle-generation';
import { CreativeAngleError, type CreativeAngleInput, type CreativeAngleProvider } from '../capabilities/creative-angle-real';
import { OpenAiCreativeAngleProvider, type OpenAiCreativeAngleConfig } from './creative-angle-openai';
import { QwenCreativeAngleProvider } from './creative-angle-qwen';
import type { QwenChatConfig } from './qwen-chat';

export class DeterministicCreativeAngleProvider implements CreativeAngleProvider {
  readonly descriptor = Object.freeze({ provider: 'deterministic-local', model: 'rules', modelVersion: '1',
    promptVersion: 'none', configurationVersion: 'creative-angle-v1', simulated: true });
  generate(input: CreativeAngleInput): Promise<unknown> { return generateCreativeAngles(input); }
}

export type CreativeAngleProviderConfig = { provider: 'fake' } | ({ provider: 'openai' } & OpenAiCreativeAngleConfig)
  | ({ provider: 'qwen' } & QwenChatConfig);

/** Caller supplies existing configuration. No env reads, activation or silent fallback. */
export function creativeAngleProvider(config: CreativeAngleProviderConfig = { provider: 'fake' }): CreativeAngleProvider {
  if (config.provider === 'fake') return new DeterministicCreativeAngleProvider();
  if (config.provider === 'openai') return new OpenAiCreativeAngleProvider(config);
  if (config.provider === 'qwen') return new QwenCreativeAngleProvider(config);
  throw new CreativeAngleError('provider-configuration', 'Unsupported Creative Angle provider.');
}
