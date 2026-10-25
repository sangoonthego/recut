export { toMilliseconds, validateScriptContent } from './domain/content-validation';
export { ScriptValidationError, ScriptBoundaryError } from './domain/errors';
export type { ScriptJson, ScriptScene, ScriptContent, ScriptSetupSnapshot, ScriptSources,
  ScriptInput, ScriptContext, ScriptProvenance, ScriptResult } from './domain/model';
export { createScriptSnapshot, scriptContextDigest } from './application/input-snapshot';
export type { ScriptSnapshot } from './application/input-snapshot';
export { createScriptResultBoundary } from './adapters/outbound/ai/result-boundary';
export { wrapControlScriptProvider, createFakeScriptProvider } from './adapters/outbound/ai/provider';
export { ScriptProviderFailure } from './application/ports/provider';
export type { ScriptProvider, ScriptProviderDescriptor } from './application/ports/provider';
export type { ScriptResultBoundary } from './application/ports/result-boundary';
