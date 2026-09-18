import type { components } from '../../contracts/generated/internal-ai';
import { validateContract } from '../../contracts/runtime';
import { provenance } from '../providers/deterministic';

type Input = components['schemas']['VariantPlanInput'];
type Output = components['schemas']['VariantPlanResult'];

/** A parameter plan, NOT generated video or a trained ReCut model. */
export async function planControlledVariant(input: Input): Promise<Output> {
  validateContract('VariantPlanInput', input);
  const result: Output = {
    taskId: input.taskId,
    experimentId: input.experimentId,
    interventionId: input.intervention.id,
    controlScriptVersionId: input.control.scriptVersionId,
    attributes: { ...input.control.attributes, [input.intervention.changedVariable]: input.targetValue },
    provenance: provenance(input),
  };
  validateContract('VariantPlanResult', result);
  return result;
}
