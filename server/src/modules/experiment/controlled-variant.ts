import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { components } from '../../../../contracts/generated/internal-ai';
import { validateContract } from '../../../../contracts/runtime';
import { AppError } from '../../shared/errors';

type Input = components['schemas']['VariantPlanInput'];
type Plan = components['schemas']['VariantPlanResult'];
export interface ExperimentControl {
  id: string;
  ownerId: string;
  approvedScriptVersionId: string;
  specification: Omit<Input, 'taskId' | 'targetValue'>;
}
export interface VariantVersionRecord {
  id: string;
  version: number;
  experimentId: string;
  interventionId: string;
  parentVersionId?: string;
  sourceJobId: string;
  plan: Plan;
}

export function assertControlledInput(input: Input) {
  validateContract('VariantPlanInput', input);
  const { changedVariable, targetRegion } = input.intervention;
  const keys = Object.keys(input.control.attributes);
  if (!keys.includes(changedVariable) || input.lockedVariables.includes(changedVariable) ||
      !isDeepStrictEqual([...input.lockedVariables].sort(), keys.filter(k => k !== changedVariable).sort()) ||
      targetRegion.startSeconds >= targetRegion.endSeconds || targetRegion.endSeconds > input.control.durationSeconds ||
      isDeepStrictEqual(input.targetValue, input.control.attributes[changedVariable])) {
    throw new AppError(422, 'INVALID_CONTROLLED_CHANGE', 'Select exactly one changed variable and lock all other attributes.');
  }
}

/** Backend validates provider suggestions; a valid schema alone does not prove valid business output. */
export function acceptVariantPlan(experiment: ExperimentControl, ownerId: string, input: Input,
  untrusted: unknown, history: readonly VariantVersionRecord[]): VariantVersionRecord {
  if (experiment.ownerId !== ownerId) throw new AppError(404, 'NOT_FOUND', 'Experiment not found.');
  assertControlledInput(input);
  if (experiment.approvedScriptVersionId !== input.control.scriptVersionId ||
      experiment.id !== input.experimentId ||
      !isDeepStrictEqual(experiment.specification, {
        experimentId: input.experimentId, control: input.control,
        intervention: input.intervention, lockedVariables: input.lockedVariables,
      })) throw new AppError(409, 'EXPERIMENT_CHANGE_REQUIRED', 'A different intervention/control requires a new experiment.');
  validateContract('VariantPlanResult', untrusted);
  const result = untrusted as Plan;
  const expected = { ...input.control.attributes, [input.intervention.changedVariable]: input.targetValue };
  if (result.taskId !== input.taskId || result.experimentId !== experiment.id ||
      result.interventionId !== input.intervention.id || result.controlScriptVersionId !== input.control.scriptVersionId ||
      !isDeepStrictEqual(result.attributes, expected)) {
    throw new AppError(422, 'VARIANT_LOCK_VIOLATION', 'Variant changed locked attributes or lineage.');
  }
  const versions = history.filter(v => v.experimentId === experiment.id);
  const replay = versions.find(v => v.sourceJobId === input.taskId);
  if (replay) {
    if (!isDeepStrictEqual(replay.plan.attributes, result.attributes)) throw new AppError(409, 'JOB_RESULT_CONFLICT', 'Job already has a different result.');
    return replay;
  }
  const previous = versions.toSorted((a, b) => b.version - a.version)[0];
  return { id: randomUUID(), experimentId: experiment.id, interventionId: input.intervention.id,
    version: (previous?.version ?? 0) + 1, parentVersionId: previous?.id, sourceJobId: input.taskId, plan: structuredClone(result) };
}
