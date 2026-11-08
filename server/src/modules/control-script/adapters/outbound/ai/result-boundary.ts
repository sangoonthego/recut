import { ContractViolation, validateContract } from '../../../../../../../contracts/runtime';
import { ScriptBoundaryError, ScriptValidationError } from '../../../domain/errors';
import { scriptSemanticDiagnostic } from '../../../domain/failure-diagnostic';
import { validateScriptContent } from '../../../domain/content-validation';
import type { ScriptResult } from '../../../domain/model';
import type { ScriptResultBoundary } from '../../../application/ports/result-boundary';

export function createScriptResultBoundary(): ScriptResultBoundary {
  return {
    parseResult(raw, expected) {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)
        || (Object.getPrototypeOf(raw) !== Object.prototype && Object.getPrototypeOf(raw) !== null))
        throw new ScriptBoundaryError('AI_SCHEMA_INVALID');
      try { validateContract('ControlScriptGenerationResult', raw); }
      catch (error) {
        if (error instanceof ContractViolation) throw new ScriptBoundaryError('AI_SCHEMA_INVALID');
        throw error;
      }
      const result = raw as ScriptResult;
      const { snapshot, descriptor } = expected;
      if (result.taskId !== snapshot.snapshot.taskId) throw new ScriptBoundaryError('AI_IDENTITY_MISMATCH');
      const provenance = result.provenance;
      if (provenance.provider !== descriptor.provider || provenance.modelVersion !== descriptor.modelVersion
        || provenance.promptVersion !== descriptor.promptVersion
        || provenance.configurationVersion !== descriptor.configurationVersion
        || provenance.simulated !== descriptor.simulated || provenance.inputDigest !== snapshot.inputDigest)
        throw new ScriptBoundaryError('AI_PROVENANCE_MISMATCH');
      try { validateScriptContent(result.content, snapshot.snapshot.setup, snapshot.snapshot); }
      catch (error) {
        if (error instanceof ScriptValidationError)
          throw new ScriptBoundaryError('AI_SCRIPT_OUTPUT_INVALID', scriptSemanticDiagnostic(error.issues));
        throw error;
      }
      const { title, scenes } = result.content;
      if (Buffer.byteLength(JSON.stringify({ expectedRevision: 1, title, scenes })) > 65536)
        throw new ScriptBoundaryError('AI_SCRIPT_OUTPUT_INVALID');
      return structuredClone(result);
    },
  };
}
