import { createHash } from 'node:crypto';
import { freeze, GenerationError } from '../../src/generation-preparation/generation-spec';
import { designDigest, validateDesign, type WorkerProfile } from '../../src/design-generation/contract';
import { utf8ByteLength } from '../../src/design-generation/prompt/prompt-budget';
import type { ControlledExperimentBundle, ExperimentManifestEntry } from './experiment-builder';

export const HISTORICAL_S6_SECONDS_PER_IMAGE = 76.49;

export const LIVE_PREFLIGHT_CHECKLIST = freeze([
  'Worker health (GET /worker/v1/health -> ready: true)',
  'Worker capabilities (GET /worker/v1/capabilities -> protocol design-worker.v1)',
  'Expected profileId (flux3-klein-int8-convrot-s2-4)',
  'Expected modelDigest (00ac8c4abb7621dc8307dbf22f3e088267215967a2f8c7d1725caae40020432c)',
  'Expected workflowDigest (b94c8621cab328f51efd3c955c1805b09fd07380ce0d80fb9385f50906001a42)',
  'Current Worker epoch recorded before job submission',
  'Available concurrency verified (maxConcurrency: 1)',
  'Reference capacity verified (maxReferences: 2, <=2 MiB each, <=4 MiB total)',
  'Prompt capacity verified (maxPromptBytes: 2800)',
  'Authorized HTTPS transport and exact RECUT_DESIGN_WORKER_HOST match',
  'Operator-approved GPU time budget and real held-out product bundle',
] as const);

export interface ExecutionPlanStep {
  readonly order: number;
  readonly pairId: string;
  readonly conditionId: 'CONDITION_A_V1' | 'CONDITION_B_V2_1';
  readonly benchmarkProductId: string;
  readonly slotId: string;
  readonly attemptId: string;
  readonly seed: number;
  readonly expectedProfileId: string;
  readonly executionStatus: 'PLANNED_OFFLINE_ONLY' | 'SKIPPED_CONDITION_REJECTED';
}

export interface PersistedAttemptRecord {
  readonly experimentId: string;
  readonly pairId: string;
  readonly conditionId: 'CONDITION_A_V1' | 'CONDITION_B_V2_1';
  readonly attemptId: string;
  readonly workerEpoch: string;
  readonly requestBodyJson: string;
  readonly requestDigest: string;
  readonly lastPhase: 'NOT_SUBMITTED' | 'SUBMITTED_UNKNOWN' | 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'EPOCH_MISMATCH';
  readonly receipt?: { readonly remoteId: string; readonly requestDigest: string };
  readonly outputSha256?: string;
}

export type RecoveryDecision =
  | { readonly action: 'REPLAY_IMMUTABLE_REQUEST'; readonly requestBodyJson: string; readonly recompiled: false }
  | { readonly action: 'POLL_EXISTING_ATTEMPT_ONLY'; readonly attemptId: string; readonly workerEpoch: string; readonly allowResubmit: false }
  | { readonly action: 'RECONCILE_UNRESOLVED_OUTCOME'; readonly reason: string; readonly allowResubmit: false }
  | { readonly action: 'TERMINAL_FAILED_NO_AUTO_RETRY'; readonly attemptId: string; readonly recompiled: false; readonly allowResubmit: false; readonly requiresNewExplicitAttempt: true }
  | { readonly action: 'ALREADY_COMPLETED'; readonly outputSha256: string };

export interface OfflineDryRunReport {
  readonly dryRunPassed: boolean;
  readonly liveExecutionEnabled: false;
  readonly networkCallsPerformed: 0;
  readonly realBenchmarkReady: boolean;
  readonly validatedRequestCount: number;
  readonly rejectedConditionCount: number;
  readonly maxConcurrencyEnforced: 1;
  readonly executionOrderSeed: number;
  readonly executionPlan: readonly ExecutionPlanStep[];
  readonly estimatedGpuBudgetsSec: {
    readonly onePairSmoke2Images: number;
    readonly fullPilotPlannedImages: number;
    readonly optionalR1R2Study18Images: number;
  };
  readonly livePreflightChecklist: typeof LIVE_PREFLIGHT_CHECKLIST;
  readonly blockers: readonly string[];
}

/**
 * Produces a deterministic, counterbalanced execution order interleaving Condition A and Condition B
 * across pairs so runtime drift does not systematically bias one compiler condition.
 */
export function buildCounterbalancedExecutionPlan(
  entries: readonly ExperimentManifestEntry[],
  orderSeed = 20261218,
): readonly ExecutionPlanStep[] {
  const byPair = new Map<string, ExperimentManifestEntry[]>();
  for (const e of entries) {
    const arr = byPair.get(e.pairId) ?? [];
    arr.push(e);
    byPair.set(e.pairId, arr);
  }

  const pairIds = [...byPair.keys()].sort((a, b) => {
    const ha = createHash('sha256').update(`${orderSeed}:${a}`).digest('hex');
    const hb = createHash('sha256').update(`${orderSeed}:${b}`).digest('hex');
    return ha.localeCompare(hb);
  });

  const steps: ExecutionPlanStep[] = [];
  let seq = 0;
  pairIds.forEach((pairId, pairIdx) => {
    const pairEntries = byPair.get(pairId) ?? [];
    const a = pairEntries.find(e => e.conditionId === 'CONDITION_A_V1');
    const b = pairEntries.find(e => e.conditionId === 'CONDITION_B_V2_1');
    // Alternate A-then-B and B-then-A across pairs for counterbalancing
    const pairOrdered = pairIdx % 2 === 0 ? [a, b] : [b, a];
    for (const entry of pairOrdered) {
      if (!entry) continue;
      seq += 1;
      steps.push(freeze({
        order: seq,
        pairId: entry.pairId,
        conditionId: entry.conditionId,
        benchmarkProductId: entry.benchmarkProductId,
        slotId: entry.requestedRole,
        attemptId: entry.workerRequestPreview?.attemptId ?? `${entry.pairId}_${entry.conditionId}_REJECTED`,
        seed: entry.seed,
        expectedProfileId: entry.workerProfileId,
        executionStatus: entry.executionStatus === 'CONDITION_REJECTED'
          ? 'SKIPPED_CONDITION_REJECTED'
          : 'PLANNED_OFFLINE_ONLY',
      }));
    }
  });
  return freeze(steps);
}

/**
 * Enforces Worker recovery and immutable-request rules:
 * - Unknown remote outcomes or epoch mismatches NEVER trigger automatic resubmission.
 * - Persisted immutable requests replay verbatim without silent recompilation.
 */
export function planRecoveryAction(record: PersistedAttemptRecord, currentEpoch: string): RecoveryDecision {
  if (record.lastPhase === 'SUCCEEDED' && record.outputSha256) {
    return freeze({ action: 'ALREADY_COMPLETED', outputSha256: record.outputSha256 });
  }
  if (record.lastPhase === 'EPOCH_MISMATCH' || record.workerEpoch !== currentEpoch) {
    return freeze({
      action: 'RECONCILE_UNRESOLVED_OUTCOME',
      reason: 'Worker epoch changed while attempt outcome remained unverified; do not auto-resubmit.',
      allowResubmit: false,
    });
  }
  if (record.lastPhase === 'SUBMITTED_UNKNOWN') {
    return freeze({
      action: 'RECONCILE_UNRESOLVED_OUTCOME',
      reason: 'Attempt submission outcome is unknown; query existing attempt status before any retry decision.',
      allowResubmit: false,
    });
  }
  if (record.lastPhase === 'QUEUED' || record.lastPhase === 'RUNNING') {
    return freeze({
      action: 'POLL_EXISTING_ATTEMPT_ONLY',
      attemptId: record.attemptId,
      workerEpoch: record.workerEpoch,
      allowResubmit: false,
    });
  }
  if (record.lastPhase === 'FAILED') {
    return freeze({
      action: 'TERMINAL_FAILED_NO_AUTO_RETRY',
      attemptId: record.attemptId,
      recompiled: false,
      allowResubmit: false,
      requiresNewExplicitAttempt: true,
    });
  }
  // NOT_SUBMITTED: verify persisted requestDigest and preserve immutable request verbatim (never recompile)
  const parsed = JSON.parse(record.requestBodyJson) as Record<string, unknown>;
  const { requestDigest, ...unsignedBody } = parsed;
  if (requestDigest !== record.requestDigest || designDigest(unsignedBody) !== record.requestDigest) {
    throw new GenerationError('DESIGN_IMMUTABLE_REQUEST_TAMPERED');
  }
  return freeze({
    action: 'REPLAY_IMMUTABLE_REQUEST',
    requestBodyJson: record.requestBodyJson,
    recompiled: false,
  });
}

/**
 * Strictly offline dry-run verifying manifest integrity, Worker schema & capability limits,
 * local reference bytes (when supplied), pair integrity, and counterbalanced execution ordering.
 */
export function runOfflineExecutionDryRun(options: {
  readonly bundle: ControlledExperimentBundle;
  readonly profile: WorkerProfile;
  readonly referenceBuffersBySha256?: ReadonlyMap<string, Buffer>;
  readonly executionOrderSeed?: number;
  readonly liveExecutionRequested?: boolean;
}): OfflineDryRunReport {
  if (options.liveExecutionRequested) {
    throw new GenerationError('DESIGN_LIVE_EXECUTION_UNAUTHORIZED', false, [
      'Live GPU execution is disabled by default during P05-A and requires explicit P05-B operator authorization.',
    ]);
  }

  const profile = validateDesign<WorkerProfile>('Profile', options.profile, 'worker');
  const { manifestDigest, ...unsignedBundle } = options.bundle;
  if (designDigest(unsignedBundle) !== manifestDigest) {
    throw new GenerationError('DESIGN_MANIFEST_DIGEST_MISMATCH');
  }

  let validatedRequestCount = 0;
  let rejectedConditionCount = 0;
  const blockers: string[] = [];

  if (!options.bundle.realBenchmarkReady) {
    if (options.bundle.provenanceKind === 'REAL_PENDING_OPERATOR_CONFIRMATION') {
      blockers.push('Operator visual identity confirmation pending: real authorized held-out products are acquired, disjointness-verified, and visually reviewed by agent; human operator confirmation is required before P05-B GPU execution.');
    } else {
      blockers.push('Gate G2 BLOCKED: real authorized held-out product references and exclusion inventory are not yet supplied.');
    }
  }

  for (const pair of options.bundle.pairReports) {
    if (pair.status === 'UNMATCHED_PAIR') {
      throw new GenerationError('DESIGN_PAIR_INTEGRITY_FAILED', false, [...pair.mismatches]);
    }
  }

  for (const entry of options.bundle.entries) {
    if (entry.executionStatus === 'CONDITION_REJECTED') {
      rejectedConditionCount += 1;
      continue;
    }
    const req = entry.workerRequestPreview;
    if (!req) {
      throw new GenerationError('DESIGN_DRYRUN_REQUEST_MISSING', false, [entry.pairId, entry.conditionId]);
    }
    validateDesign('Request', req, 'worker');

    const promptBytes = utf8ByteLength(req.prompt);
    if (promptBytes > profile.maxPromptBytes) {
      throw new GenerationError('DESIGN_WORKER_LIMIT_VIOLATION', false, [`prompt_bytes:${promptBytes}>${profile.maxPromptBytes}`]);
    }
    if (req.references.length < 1 || req.references.length > profile.maxReferences) {
      throw new GenerationError('DESIGN_WORKER_LIMIT_VIOLATION', false, [`ref_count:${req.references.length}>${profile.maxReferences}`]);
    }
    const totalRefBytes = req.references.reduce((acc, r) => acc + r.sizeBytes, 0);
    if (totalRefBytes > profile.maxTotalReferenceBytes) {
      throw new GenerationError('DESIGN_WORKER_LIMIT_VIOLATION', false, [`total_ref_bytes:${totalRefBytes}>${profile.maxTotalReferenceBytes}`]);
    }
    if (req.modelDigest !== profile.modelDigest || req.workflowDigest !== profile.workflowDigest || req.profileId !== profile.id) {
      throw new GenerationError('DESIGN_WORKER_PROFILE_MISMATCH', false, [entry.pairId, entry.conditionId]);
    }
    if (!profile.sizes.some(s => s.width === req.inference.width && s.height === req.inference.height)) {
      throw new GenerationError('DESIGN_WORKER_LIMIT_VIOLATION', false, [`unsupported_size:${req.inference.width}x${req.inference.height}`]);
    }

    if (options.referenceBuffersBySha256) {
      for (const ref of req.references) {
        const buf = options.referenceBuffersBySha256.get(ref.sha256);
        if (!buf) {
          throw new GenerationError('DESIGN_REFERENCE_BYTES_MISSING', false, [ref.sha256]);
        }
        const actualSha = createHash('sha256').update(buf).digest('hex');
        if (actualSha !== ref.sha256 || buf.byteLength !== ref.sizeBytes || buf.byteLength > profile.maxReferenceBytes) {
          throw new GenerationError('DESIGN_REFERENCE_INTEGRITY_FAILED', false, [ref.sha256]);
        }
      }
    }
    validatedRequestCount += 1;
  }

  const orderSeed = options.executionOrderSeed ?? 20261218;
  const executionPlan = buildCounterbalancedExecutionPlan(options.bundle.entries, orderSeed);
  const plannedCount = executionPlan.filter(s => s.executionStatus === 'PLANNED_OFFLINE_ONLY').length;

  return freeze({
    dryRunPassed: true,
    liveExecutionEnabled: false,
    networkCallsPerformed: 0,
    realBenchmarkReady: options.bundle.realBenchmarkReady,
    validatedRequestCount,
    rejectedConditionCount,
    maxConcurrencyEnforced: 1,
    executionOrderSeed: orderSeed,
    executionPlan,
    estimatedGpuBudgetsSec: {
      onePairSmoke2Images: Number((2 * HISTORICAL_S6_SECONDS_PER_IMAGE).toFixed(2)),
      fullPilotPlannedImages: Number((plannedCount * HISTORICAL_S6_SECONDS_PER_IMAGE).toFixed(2)),
      optionalR1R2Study18Images: Number((18 * HISTORICAL_S6_SECONDS_PER_IMAGE).toFixed(2)),
    },
    livePreflightChecklist: LIVE_PREFLIGHT_CHECKLIST,
    blockers,
  });
}
