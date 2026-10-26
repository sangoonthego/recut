import { ControlScriptError, type ControlScriptProvider } from '../../../../../../../ai/capabilities/control-script-generation';
import { controlScriptProvider } from '../../../../../../../ai/providers/control-script';
import { ScriptBoundaryError } from '../../../domain/errors';
import type { ScriptProvider } from '../../../application/ports/provider';
import { ScriptProviderFailure } from '../../../application/ports/provider';

export function wrapControlScriptProvider(raw: ControlScriptProvider): ScriptProvider {
  return {
    descriptor: Object.freeze({ ...raw.descriptor }),
    async generate(input) {
      try { return await raw.generate(structuredClone(input)); }
      catch (error) {
        if (error instanceof ControlScriptError) {
          if (error.transient || error.kind === 'provider-timeout' || error.kind === 'provider-error')
            throw new ScriptProviderFailure('AI_PROVIDER_ERROR', true);
          switch (error.kind) {
            case 'provider-configuration':
            case 'unsupported-configuration':
              throw new ScriptProviderFailure('AI_PROVIDER_ERROR', false);
            case 'malformed-output':
              throw new ScriptBoundaryError('AI_SCHEMA_INVALID');
            case 'invalid-output':
              throw new ScriptBoundaryError('AI_SCRIPT_OUTPUT_INVALID');
            case 'provenance-mismatch':
              throw new ScriptBoundaryError('AI_PROVENANCE_MISMATCH');
          }
        }
        throw new ScriptProviderFailure('AI_PROVIDER_ERROR', true);
      }
    },
  };
}

export function createFakeScriptProvider(): ScriptProvider {
  return wrapControlScriptProvider(controlScriptProvider({ provider: 'fake' }));
}
