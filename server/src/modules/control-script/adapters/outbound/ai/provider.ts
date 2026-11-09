import { ControlScriptError, type ControlScriptProvider } from '../../../../../../../ai/capabilities/control-script-generation';
import { controlScriptProvider } from '../../../../../../../ai/providers/control-script';
import { withAvailability } from '../../../../../../../ai/providers/qwen-chat';
import { QwenControlScriptError, QwenControlScriptProvider } from '../../../../../../../ai/providers/control-script-qwen';
import { ScriptBoundaryError } from '../../../domain/errors';
import { safeScriptFailureDiagnostic, safeScriptResponseMetadata } from '../../../domain/failure-diagnostic';
import type { ScriptProvider } from '../../../application/ports/provider';
import { ScriptProviderFailure } from '../../../application/ports/provider';

export function wrapControlScriptProvider(raw: ControlScriptProvider): ScriptProvider {
  return {
    descriptor: Object.freeze({ ...raw.descriptor }),
    ...(raw instanceof QwenControlScriptProvider ? {
      diagnosticFor(output: unknown) {
        const metadata = raw.diagnosticFor(output);
        return safeScriptResponseMetadata(metadata);
      },
    } : {}),
    async generate(input) {
      try { return await raw.generate(structuredClone(input)); }
      catch (error) {
        if (error instanceof ControlScriptError) {
          const diagnostic = error instanceof QwenControlScriptError
            ? safeScriptFailureDiagnostic(error.diagnostic) : undefined;
          if (error.transient || error.kind === 'provider-timeout' || error.kind === 'provider-error')
            throw withAvailability(new ScriptProviderFailure('AI_PROVIDER_ERROR', true, diagnostic), error);
          switch (error.kind) {
            case 'provider-configuration':
            case 'unsupported-configuration':
              throw withAvailability(new ScriptProviderFailure('AI_PROVIDER_ERROR', false, diagnostic), error);
            case 'malformed-output':
            case 'schema-invalid-output':
              throw new ScriptBoundaryError('AI_SCHEMA_INVALID', diagnostic);
            case 'invalid-output':
              throw new ScriptBoundaryError('AI_SCRIPT_OUTPUT_INVALID', diagnostic);
            case 'provenance-mismatch':
              throw new ScriptBoundaryError('AI_PROVENANCE_MISMATCH', diagnostic);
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
