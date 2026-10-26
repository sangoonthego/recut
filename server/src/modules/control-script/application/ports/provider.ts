import type { ScriptInput } from '../../domain/model';

export interface ScriptProviderDescriptor {
  readonly provider: string;
  readonly model: string;
  readonly modelVersion: string;
  readonly promptVersion: string;
  readonly configurationVersion: string;
  readonly simulated: boolean;
}

export interface ScriptProvider {
  readonly descriptor: ScriptProviderDescriptor;
  generate(input: ScriptInput): Promise<unknown>;
}

export class ScriptProviderFailure extends Error {
  constructor(readonly code: 'AI_PROVIDER_ERROR', readonly retryable: boolean) {
    super('Control Script provider could not complete.');
    this.name = 'ScriptProviderFailure';
  }
}
