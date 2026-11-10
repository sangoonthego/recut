import type { PipelineStates } from '../../domain/model';

/** Reads the owner's current Angle and Script states. Ownership failures must propagate unchanged. */
export interface ApprovedPipelineReader {
  read(ownerId: string, projectId: string): Promise<PipelineStates>;
}
