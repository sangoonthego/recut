import { freeze } from '../../src/generation-preparation/generation-spec';
import {
  designDigest,
  validateDesign,
  type AssetSpec,
  type Binding,
  type ImageSpec,
  type WorkerProfile,
} from '../../src/design-generation/contract';

export type PairIntegrityStatus =
  | 'MATCHED_EXECUTABLE_PAIR'
  | 'BASELINE_REPRESENTATION_LIMITATION'
  | 'CONDITION_REJECTED'
  | 'UNMATCHED_PAIR';

export interface NormalizedWorkerRequestPreview {
  readonly protocol: 'design-worker.v1';
  readonly attemptId: string;
  readonly generationId: string;
  readonly slotId: string;
  readonly effectiveRole: ImageSpec['effectiveRole'];
  readonly specDigest: string;
  readonly requestDigest: string;
  readonly expectedWorkerEpoch: string;
  readonly profileId: string;
  readonly workflowDigest: string;
  readonly modelDigest: string;
  readonly prompt: string;
  readonly inference: ImageSpec['inference'];
  readonly references: readonly {
    readonly slot: number;
    readonly stageId: string;
    readonly sha256: string;
    readonly sizeBytes: number;
    readonly mime: 'image/jpeg' | 'image/png' | 'image/webp';
  }[];
  readonly deadlineAt: string;
}

export interface ConditionOutcomeForPair {
  readonly conditionId: 'CONDITION_A_V1' | 'CONDITION_B_V2_1';
  readonly status: 'COMPILED' | 'REJECTED';
  readonly rejectionError?: string;
  readonly compilerVersion?: string;
  readonly compilerImplementationFingerprint?: string;
  readonly compilerSourceDigest?: string;
  readonly campaignPlanDigest: string;
  readonly assetSpecDigest: string;
  readonly inputEvidenceDigest: string;
  readonly assetSpec?: AssetSpec;
  readonly spec?: ImageSpec;
  readonly workerRequestPreview?: NormalizedWorkerRequestPreview;
  readonly referenceBindings: readonly Binding[];
  readonly referenceOrder: readonly string[];
  readonly referenceContentDigests: readonly string[];
  readonly representationLimitations: readonly string[];
}

export interface PairIntegrityValidationResult {
  readonly pairId: string;
  readonly status: PairIntegrityStatus;
  readonly valid: boolean;
  readonly mismatches: readonly string[];
  readonly allowedDifferences: readonly string[];
  readonly representationLimitations: readonly string[];
}

/**
 * Builds a schema-validated Worker Request preview (contracts/schemas/design-generation-worker-v1.json)
 * for offline dry-run and pair-level locked-variable comparison without network access.
 */
export function buildNormalizedWorkerRequestPreview(options: {
  readonly spec: ImageSpec;
  readonly attemptId: string;
  readonly expectedWorkerEpoch: string;
  readonly deadlineAt: string;
  readonly referenceMeta: readonly { readonly sha256: string; readonly sizeBytes: number; readonly mime: 'image/jpeg' | 'image/png' | 'image/webp' }[];
  readonly profile: WorkerProfile;
}): NormalizedWorkerRequestPreview {
  const { spec, attemptId, expectedWorkerEpoch, deadlineAt, referenceMeta, profile } = options;
  const staged = spec.bindings.map((binding, idx) => {
    const meta = referenceMeta[idx];
    return {
      slot: binding.slot,
      stageId: `dryrun_stage_${binding.slot}_${binding.sha256.slice(0, 12)}`,
      sha256: binding.sha256,
      sizeBytes: meta?.sizeBytes ?? 1,
      mime: meta?.mime ?? ('image/png' as const),
    };
  });

  const unsignedReq = {
    protocol: 'design-worker.v1' as const,
    attemptId,
    generationId: spec.generationId,
    slotId: spec.slotId,
    effectiveRole: spec.effectiveRole,
    specDigest: spec.specDigest,
    expectedWorkerEpoch,
    profileId: profile.id,
    workflowDigest: spec.workflowDigest,
    modelDigest: spec.modelDigest,
    prompt: spec.prompt.text,
    inference: spec.inference,
    references: staged,
    deadlineAt,
  };
  const request = {
    ...unsignedReq,
    requestDigest: designDigest(unsignedReq),
  };
  return freeze(validateDesign<NormalizedWorkerRequestPreview>('Request', request, 'worker'));
}

/**
 * Independently validates that all locked generation variables are strictly identical across
 * Condition A (v1) and Condition B (v2.1) by inspecting the actual normalized requests and specs.
 */
export function validateCompilerPairIntegrity(options: {
  readonly pairId: string;
  readonly conditionA: ConditionOutcomeForPair;
  readonly conditionB: ConditionOutcomeForPair;
}): PairIntegrityValidationResult {
  const { pairId, conditionA, conditionB } = options;
  const mismatches: string[] = [];
  const allowedDifferences: string[] = [];
  const representationLimitations = [
    ...conditionA.representationLimitations,
    ...conditionB.representationLimitations,
  ];

  if (conditionA.status === 'REJECTED' || conditionB.status === 'REJECTED') {
    return freeze({
      pairId,
      status: 'CONDITION_REJECTED',
      valid: false,
      mismatches: [
        ...(conditionA.status === 'REJECTED' ? [`CONDITION_A_REJECTED:${conditionA.rejectionError ?? 'UNKNOWN'}`] : []),
        ...(conditionB.status === 'REJECTED' ? [`CONDITION_B_REJECTED:${conditionB.rejectionError ?? 'UNKNOWN'}`] : []),
      ],
      allowedDifferences,
      representationLimitations,
    });
  }

  const reqA = conditionA.workerRequestPreview;
  const reqB = conditionB.workerRequestPreview;
  const specA = conditionA.spec;
  const specB = conditionB.spec;

  if (!reqA || !reqB || !specA || !specB) {
    return freeze({
      pairId,
      status: 'UNMATCHED_PAIR',
      valid: false,
      mismatches: ['MISSING_COMPILED_SPEC_OR_REQUEST_PREVIEW'],
      allowedDifferences,
      representationLimitations,
    });
  }

  if (!conditionA.compilerVersion || !conditionA.compilerImplementationFingerprint || !conditionA.compilerSourceDigest) {
    mismatches.push('MISSING_PROVENANCE_CONDITION_A');
  }
  if (!conditionB.compilerVersion || !conditionB.compilerImplementationFingerprint || !conditionB.compilerSourceDigest) {
    mismatches.push('MISSING_PROVENANCE_CONDITION_B');
  }
  if (conditionA.campaignPlanDigest !== conditionB.campaignPlanDigest) {
    mismatches.push('CAMPAIGN_PLAN_DIGEST_MISMATCH');
  }
  if (conditionA.assetSpecDigest !== conditionB.assetSpecDigest) {
    mismatches.push('ASSET_SPEC_DIGEST_MISMATCH');
  }
  if (conditionA.inputEvidenceDigest !== conditionB.inputEvidenceDigest) {
    mismatches.push('INPUT_EVIDENCE_DIGEST_MISMATCH');
  }
  if (reqA.profileId !== reqB.profileId) {
    mismatches.push('WORKER_PROFILE_MISMATCH');
  }
  if (reqA.modelDigest !== reqB.modelDigest) {
    mismatches.push('MODEL_DIGEST_MISMATCH');
  }
  if (reqA.workflowDigest !== reqB.workflowDigest) {
    mismatches.push('WORKFLOW_DIGEST_MISMATCH');
  }
  if (reqA.inference.seed !== reqB.inference.seed) {
    mismatches.push('SEED_MISMATCH');
  }
  if (reqA.inference.width !== reqB.inference.width || reqA.inference.height !== reqB.inference.height) {
    mismatches.push('RESOLUTION_MISMATCH');
  }
  if (
    reqA.inference.steps !== reqB.inference.steps
    || reqA.inference.guidance !== reqB.inference.guidance
    || reqA.inference.sampler !== reqB.inference.sampler
    || reqA.inference.scheduler !== reqB.inference.scheduler
  ) {
    mismatches.push('SAMPLING_MISMATCH');
  }
  if (reqA.references.length !== reqB.references.length) {
    mismatches.push('REFERENCE_COUNT_MISMATCH');
  } else {
    for (let i = 0; i < reqA.references.length; i += 1) {
      const a = reqA.references[i];
      const b = reqB.references[i];
      if (a.sha256 !== b.sha256 || a.sizeBytes !== b.sizeBytes || a.mime !== b.mime) {
        mismatches.push(`REFERENCE_BYTES_OR_ORDER_MISMATCH:slot_${i + 1}`);
      }
      if (a.slot !== b.slot) {
        mismatches.push(`REFERENCE_SLOT_MISMATCH:slot_${i + 1}`);
      }
    }
  }
  if (JSON.stringify(conditionA.referenceOrder) !== JSON.stringify(conditionB.referenceOrder)) {
    mismatches.push('REFERENCE_ORDER_METADATA_MISMATCH');
  }
  if (reqA.attemptId === reqB.attemptId && reqA.requestDigest !== reqB.requestDigest) {
    mismatches.push('ATTEMPT_ID_REUSED_ACROSS_DIFFERENT_REQUESTS');
  }

  // Expected compiler-dependent differences (explicitly allowed, NOT treated as mismatches)
  if (reqA.prompt !== reqB.prompt) allowedDifferences.push('prompt_text_differs_by_compiler');
  if (specA.prompt.compilerVersion !== specB.prompt.compilerVersion) allowedDifferences.push('compiler_version_differs');
  if (specA.specDigest !== specB.specDigest) allowedDifferences.push('spec_digest_differs_by_prompt');
  if (reqA.requestDigest !== reqB.requestDigest) allowedDifferences.push('request_digest_differs_by_prompt');

  if (mismatches.length > 0) {
    return freeze({
      pairId,
      status: 'UNMATCHED_PAIR',
      valid: false,
      mismatches,
      allowedDifferences,
      representationLimitations,
    });
  }

  const status: PairIntegrityStatus =
    representationLimitations.length > 0
      ? 'BASELINE_REPRESENTATION_LIMITATION'
      : 'MATCHED_EXECUTABLE_PAIR';

  return freeze({
    pairId,
    status,
    valid: true,
    mismatches: [],
    allowedDifferences,
    representationLimitations,
  });
}
