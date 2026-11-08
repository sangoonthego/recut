import { planShots, validateShotManifest } from './shot-planning';
import { compilePrompts, validatePromptManifest } from './prompt-compiler';
import { auditWorkflows, validateWorkflowAudit } from './workflow-audit';
import { buildExperimentPackage, verifyExperimentPackage } from './experiment-package';
import { PreparationError, type ShotPlanningInput } from './types';

export interface GenerationPreparationInput extends ShotPlanningInput {
  contextBytes: Uint8Array; evidenceBytes: Uint8Array; probeId?: string;
}

/** Thin deterministic sequence; no jobs, model calls, persistence or background execution. */
export async function runGenerationPreparation(input: GenerationPreparationInput) {
  const shots = planShots(input);
  if (validateShotManifest(shots, input).length) throw new PreparationError('PREP_S04_INVALID');
  const prompts = compilePrompts({ input, shots });
  if (validatePromptManifest(prompts, { input, shots }).length) throw new PreparationError('PREP_S05_INVALID');
  const workflow = auditWorkflows({ prompts, assets: shots.assets });
  if (validateWorkflowAudit(workflow, { prompts, assets: shots.assets }).length) throw new PreparationError('PREP_S06_INVALID');
  const result = await buildExperimentPackage({ input, contextBytes: input.contextBytes, evidenceBytes: input.evidenceBytes,
    shots, prompts, workflow, probeId: input.probeId ?? 'research-hero-01' });
  const verification = await verifyExperimentPackage(result.files);
  if (!verification.valid) throw new PreparationError('PREP_S07_INVALID');
  return { ...result, shots, prompts, workflow, verification, technicalStatus: 'PASS' as const,
    creativeReadiness: input.foundation.creativeReadiness, productionExportReady: false as const };
}
