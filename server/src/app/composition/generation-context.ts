import { inspectGenerationContext } from '../../../../contracts/generation-context';
import { GenerationContextService, type ApprovedPipelineReader, type JsonObject } from '../../modules/generation-context';

type StateRead = (ownerId: string, projectId: string) => Promise<unknown> | unknown;

/** Existing, unchanged service reads that already enforce ownership and return the approved states. */
export interface PipelineStateReads {
  readonly creativeAngle: { getState: StateRead };
  readonly controlScript: { getState: StateRead };
}

/**
 * Binds the module's reader port to the two existing state reads and its validator port to the frozen
 * contract inspector. The two reads are sequential and not one transaction: a confirmation between them
 * surfaces as a stale/relationship issue in the report, never as a silently merged context.
 */
export function createGenerationContextService(reads: PipelineStateReads, options: { now?: () => Date } = {}): GenerationContextService {
  const reader: ApprovedPipelineReader = {
    async read(ownerId, projectId) {
      const angleState = await reads.creativeAngle.getState(ownerId, projectId);
      const scriptState = await reads.controlScript.getState(ownerId, projectId);
      return { angleState: angleState as JsonObject, scriptState: scriptState as JsonObject };
    },
  };
  return new GenerationContextService(reader, { inspect: inspectGenerationContext }, options);
}
