import { randomUUID } from 'node:crypto';
import {
  canonicalDigest,
  identityDigest,
  planDigest,
  specDigest,
  textDigest,
  workerRequestDigest,
} from '../../domain/digests';
import {
  MARKETING_COPY_GROUNDING_VALIDATOR_VERSION,
  assertMarketingCopyGrounded,
  validateMarketingCopyGrounding,
} from '../../domain/grounding';
import {
  MARKETING_COPY_V2_PROMPT_SHA256,
  MARKETING_COPY_V2_PROMPT_VERSION,
  decodeContentRegenRequestId,
  normalizeMarketingCopyFields,
  resolveMarketingBriefContext,
  type MarketingCopyRewriteIntent,
} from '../../domain/marketing-copy';
import {
  DESIGN_FACT_FIELDS,
  DesignDomainError,
  REFERENCE_CLASSIFICATIONS,
  type DesignCampaignPlan,
  type DesignContentStatus,
  type DesignCopyFields,
  type DesignInvocationEvidence,
  type DesignReferenceBinding,
  type DesignSlotState,
  type DesignThemeId,
  type DesignThemeSpec,
  type DesignWorkerRequest,
  type ImageGenerationSpec,
  type ReferenceClassification,
} from '../../domain/model';
import { aggregateCampaignOutcome } from '../../domain/state-machine';
import {
  selectProductUnderstandingReferences,
  type ReferenceCandidateInput,
  type ReferenceSelectionOptions,
  type ReferenceSelectionResult,
} from '../../domain/reference-selection';
import { normalizeAndValidateProductIntelligenceV2 } from '../../domain/product-intelligence';
import {
  ADAPTIVE_EXECUTION_PROVENANCE_VERSION,
  TARGETED_REGENERATION_PROVENANCE_VERSION,
  buildAdaptiveImageSpecFromSnapshot,
  readAdaptiveExecutionSnapshot,
  type AdaptiveExecutionImageSnapshot,
  type AdaptiveExecutionSnapshot,
  type TargetedRegenerationPlan,
} from '../../domain/adaptive-execution';
import {
  DesignCapabilityError,
  type DesignAiAttachment,
  type DesignAiAttachmentBinary,
  type DesignAiCapabilitiesPort,
  type ProductUnderstandingResult,
} from '../ports/ai';
import type { DesignMediaPort } from '../ports/media';
import type { DesignReferenceAssessorPort } from '../ports/reference-assessor';
import type { DesignJobOrchestratorPort } from '../ports/service';
import type {
  DesignGenerationStore,
  DesignGenerationTransaction,
  StoredCampaignRecord,
  StoredGenerationRecord,
  StoredJobRecord,
  StoredPinnedReferenceRecord,
  StoredSlotRecord,
} from '../ports/store';
import type {
  DesignWorkerPort,
  DesignWorkerProfile,
  DesignWorkerReceipt,
  DesignWorkerStatus,
} from '../ports/worker';
import {
  createPendingDesignAssetIntent,
  reconcileAndCleanupPendingAsset,
  type DesignAssetLifecycleLogger,
  type DurableDesignAssetIntent,
} from './asset-intent-reconciler';

const LEASE_DURATION_MS = 120_000;
const WORKER_DEADLINE_MS = 300_000;
const DEFAULT_WORKER_POLL_INTERVAL_MS = 250;
const DEFAULT_WORKER_MAX_POLL_ATTEMPTS = 120;
const DEFAULT_MAX_OUTPUT_DOWNLOAD_RETRIES = 2;
const CONSTRAINTS_VERSION = 'design_constraints_v1';
const MAX_COPY_GROUNDING_REPAIR_ATTEMPTS = 1;

const THEME_SPECS: Record<DesignThemeId, DesignThemeSpec> = {
  'sculptural-luxury': {
    themeId: 'sculptural-luxury',
    themeRevision: 1,
    mood: 'Sculptural warm stone luxury',
    palette: ['#E8DFD1', '#B89B72', '#2F2621'],
    materials: ['travertine stone', 'brushed brass'],
    lighting: 'Directional warm key light with soft architectural shadow',
    composition: 'Balanced plinth composition with strong negative space',
  },
  'optical-art': {
    themeId: 'optical-art',
    themeRevision: 1,
    mood: 'Crisp geometric studio contrast',
    palette: ['#F4F2ED', '#1E1E1E', '#C9B38C'],
    materials: ['matte acrylic', 'tinted glass'],
    lighting: 'High-clarity studio edge light with geometric shadows',
    composition: 'Graphic asymmetrical alignment',
  },
  'botanical-editorial': {
    themeId: 'botanical-editorial',
    themeRevision: 1,
    mood: 'Soft garden daylight editorial',
    palette: ['#F5E9D6', '#8DA07B', '#4F5D46'],
    materials: ['cream limestone', 'sheer linen'],
    lighting: 'Warm indirect morning daylight with dappled foliage',
    composition: 'Upright product anchor with organic natural framing',
  },
  'abstract-liquid': {
    themeId: 'abstract-liquid',
    themeRevision: 1,
    mood: 'Fluid luminous serum refraction',
    palette: ['#EDF3F6', '#9CC2D5', '#274454'],
    materials: ['rippled glass', 'clear water'],
    lighting: 'Cool backlit refraction with specular highlights',
    composition: 'Centered hero with liquid horizon reflections',
  },
  'clinical-science': {
    themeId: 'clinical-science',
    themeRevision: 1,
    mood: 'Precision dermatological clarity',
    palette: ['#F7F8FA', '#D6E0EB', '#1D334A'],
    materials: ['frosted glass', 'matte white acrylic'],
    lighting: 'Even clinical daylight with crisp rim definition',
    composition: 'Clean frontal symmetry on neutral pedestal',
  },
  'modern-bold': {
    themeId: 'modern-bold',
    themeRevision: 1,
    mood: 'Vibrant editorial color block',
    palette: ['#F5E5DB', '#D96B43', '#231F20'],
    materials: ['coated ceramic', 'colored resin'],
    lighting: 'Punchy studio softbox with clean shadow falloff',
    composition: 'Dynamic diagonal anchor with bold color backdrop',
  },
};

const PROFILE_INFERENCE_DEFAULTS: Readonly<
  Record<
    string,
    {
      readonly steps: number;
      readonly sampler: string;
      readonly scheduler: string;
      readonly guidance: number;
    }
  >
> = {
  'mock-flux-image-v1': {
    steps: 4,
    sampler: 'euler',
    scheduler: 'flux2',
    guidance: 1,
  },
  'flux3-klein-int8-convrot-s2-4': {
    steps: 16,
    sampler: 'euler',
    scheduler: 'simple',
    guidance: 1,
  },
  'flux3-klein-base-bf16-lora-v3-s4': {
    steps: 28,
    sampler: 'euler',
    scheduler: 'simple',
    guidance: 4,
  },
};

const FALLBACK_INFERENCE_DEFAULTS = {
  steps: 4,
  sampler: 'euler',
  scheduler: 'simple',
  guidance: 1,
} as const;

const FACT_FIELD_SET = new Set<string>(DESIGN_FACT_FIELDS);
const REF_CLASS_SET = new Set<string>(REFERENCE_CLASSIFICATIONS);

export interface DesignAnalysisDiagnosticEvent {
  readonly event: 'design_product_understanding_analysis';
  readonly jobId: string;
  readonly campaignId: string;
  readonly analysisId: string | null;
  readonly algorithmVersion: string;
  readonly inputFingerprint: string | null;
  readonly submittedReferenceCount: number;
  readonly eligibleReferenceCount: number;
  readonly selectedReferenceCount: number;
  readonly selectedMediaIds: readonly string[];
  readonly excludedCandidates: readonly {
    readonly mediaId: string;
    readonly reason: string | null;
  }[];
  readonly providerRequestCount: number;
  readonly queueDurationMs: number;
  readonly mediaPreparationDurationMs: number;
  readonly selectionDurationMs: number;
  readonly providerInferenceDurationMs: number | null;
  readonly validationDurationMs: number | null;
  readonly endToEndDurationMs: number;
  readonly provider: string | null;
  readonly model: string | null;
  readonly simulated: boolean | null;
  readonly usage: {
    readonly inputTokens?: number;
    readonly outputTokens?: number;
    readonly totalTokens?: number;
  } | null;
  readonly analysisVersion?: string | null;
  readonly promptVersion?: string | null;
  readonly promptSha256?: string | null;
  readonly schemaVersion?: string | null;
  readonly httpStatus?: number | null;
  readonly finishReason?: string | null;
  readonly maxOutputTokens?: number | null;
  readonly providerRequestId?: string | null;
  readonly validationResult?: 'PASSED' | 'FAILED' | 'NOT_RUN';
  readonly normalizationResult?: string | null;
  readonly omittedDerivedCount?: number | null;
  readonly failureClassification?: string | null;
  readonly outcome: 'SUCCEEDED' | 'CANCELLED' | 'FAILED';
  readonly errorCode: string | null;
}

export interface DesignJobOrchestratorOptions {
  readonly clock?: () => Date;
  readonly leaseDurationMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly workerPollIntervalMs?: number;
  readonly workerMaxPollAttempts?: number;
  readonly maxOutputDownloadRetries?: number;
  readonly inferenceDefaults?: {
    readonly steps: number;
    readonly sampler: string;
    readonly scheduler: string;
    readonly guidance: number;
  };
  readonly logger?: DesignAssetLifecycleLogger;
  readonly referenceAssessor?: DesignReferenceAssessorPort;
  readonly referenceSelectionOptions?: ReferenceSelectionOptions;
  readonly onAnalysisDiagnostic?: (event: DesignAnalysisDiagnosticEvent) => void;
}

class FencedJobError extends Error {
  constructor(readonly cancelRequested: boolean) {
    super('Job execution was fenced by cancellation or lease change.');
    this.name = 'FencedJobError';
  }
}

function isAmbiguousSubmitError(error: unknown): boolean {
  if (error instanceof DesignDomainError) {
    return (
      error.code === 'DESIGN_WORKER_OUTCOME_UNKNOWN'
      || (error.code === 'DESIGN_WORKER_UNAVAILABLE' && error.retryable)
    );
  }
  if (error && typeof error === 'object') {
    const rec = error as Record<string, unknown>;
    if (typeof rec.code === 'string' && rec.code.startsWith('WORKER_')) {
      return (
        rec.code === 'WORKER_UNAVAILABLE'
        || rec.code === 'WORKER_THROTTLED'
        || rec.code === 'WORKER_OUTCOME_UNKNOWN'
      );
    }
  }
  return error instanceof Error;
}

function isRetryableOutputTransferError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const rec = error as Record<string, unknown>;
  return (
    rec.retryable === true
    && (rec.code === 'WORKER_UNAVAILABLE' || rec.code === 'WORKER_THROTTLED')
  );
}

function isUnreconcilableReadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const rec = error as Record<string, unknown>;
  return (
    rec.code === 'WORKER_NOT_FOUND'
    || rec.code === 'WORKER_EPOCH_MISMATCH'
    || rec.code === 'WORKER_OUTCOME_UNKNOWN'
    || rec.code === 'WORKER_INTEGRITY_FAILED'
  );
}

function receiptMatchesAttempt(
  receipt: DesignWorkerReceipt,
  expected: {
    readonly attemptId: string;
    readonly workerEpoch: string;
    readonly requestDigest: string;
    readonly specDigest: string;
  },
): boolean {
  return (
    receipt.attemptId === expected.attemptId
    && receipt.workerEpoch === expected.workerEpoch
    && receipt.requestDigest === expected.requestDigest
    && receipt.specDigest === expected.specDigest
  );
}

function readErrorMeta(error: unknown): {
  readonly code: string;
  readonly retryable: boolean;
  readonly outcomeUnknown: boolean;
} {
  if (error instanceof DesignDomainError) {
    return {
      code: error.code,
      retryable: error.retryable,
      outcomeUnknown: error.code === 'DESIGN_WORKER_OUTCOME_UNKNOWN',
    };
  }
  if (error && typeof error === 'object') {
    const rec = error as Record<string, unknown>;
    if (typeof rec.code === 'string' && rec.code.startsWith('WORKER_')) {
      const outcomeUnknown =
        rec.code === 'WORKER_EPOCH_MISMATCH'
        || rec.code === 'WORKER_OUTCOME_UNKNOWN'
        || rec.code === 'WORKER_NOT_FOUND';
      return {
        code: outcomeUnknown ? 'DESIGN_WORKER_OUTCOME_UNKNOWN' : 'DESIGN_WORKER_UNAVAILABLE',
        retryable: !outcomeUnknown && rec.retryable === true,
        outcomeUnknown,
      };
    }
    if (typeof rec.category === 'string') {
      const cat = rec.category;
      if (cat === 'RATE_LIMIT') {
        const kind = error instanceof DesignCapabilityError ? error.throttleKind : undefined;
        const code = kind === 'local_budget' ? 'DESIGN_BUDGET_EXHAUSTED'
          : kind === 'provider_quota' || kind === 'provider_http_429' ? 'SERVICE_UNAVAILABLE' : 'RATE_LIMITED';
        return { code, retryable: rec.retryable === true, outcomeUnknown: false };
      }
      const invalidOutput =
        cat === 'BAD_OUTPUT' || cat === 'SAFETY' || cat === 'CAPABILITY' || cat === 'INTEGRITY';
      const retryable = !invalidOutput && rec.retryable === true;
      return {
        code: invalidOutput ? 'DESIGN_CAPABILITY_INVALID_OUTPUT' : 'DESIGN_WORKER_UNAVAILABLE',
        retryable,
        outcomeUnknown: false,
      };
    }
  }
  return {
    code: 'DESIGN_WORKER_UNAVAILABLE',
    retryable: false,
    outcomeUnknown: false,
  };
}

function validateUnderstandingResult(
  result: ProductUnderstandingResult,
  expectedAnalysisId: string,
  pinnedRefs: readonly StoredPinnedReferenceRecord[],
): void {
  if (result.analysisId !== expectedAnalysisId) {
    throw new DesignDomainError(
      'DESIGN_CAPABILITY_INVALID_OUTPUT',
      'Product understanding analysisId mismatch.',
      false,
    );
  }
  if (result.references.length !== pinnedRefs.length) {
    throw new DesignDomainError(
      'DESIGN_CAPABILITY_INVALID_OUTPUT',
      'Product understanding reference metadata count mismatch.',
      false,
    );
  }

  const submittedByMediaId = new Map(pinnedRefs.map((ref) => [ref.mediaId, ref]));
  const seenRefIds = new Set<string>();
  for (const ref of result.references) {
    const submitted = submittedByMediaId.get(ref.mediaId);
    if (!submitted || seenRefIds.has(ref.mediaId) || ref.sha256 !== submitted.derivativeSha256) {
      throw new DesignDomainError(
        'DESIGN_CAPABILITY_INVALID_OUTPUT',
        'Product understanding returned unknown or mismatched reference metadata.',
        false,
      );
    }
    if (
      ref.roles.length === 0
      || ref.roles.some((role) => !REF_CLASS_SET.has(role))
      || ref.evidence.some((ev) => !submittedByMediaId.has(ev.mediaId) || !ev.observation.trim())
    ) {
      throw new DesignDomainError(
        'DESIGN_CAPABILITY_INVALID_OUTPUT',
        'Product understanding returned invalid reference roles or evidence.',
        false,
      );
    }
    seenRefIds.add(ref.mediaId);
  }

  const seenFactIds = new Set<string>();
  for (const fact of result.facts) {
    if (
      !fact.factId.trim()
      || seenFactIds.has(fact.factId)
      || !FACT_FIELD_SET.has(fact.field)
      || !fact.value.trim()
      || fact.evidence.length === 0
      || fact.evidence.some((ev) => !submittedByMediaId.has(ev.mediaId) || !ev.observation.trim())
    ) {
      throw new DesignDomainError(
        'DESIGN_CAPABILITY_INVALID_OUTPUT',
        'Product understanding returned invalid candidate fact or evidence.',
        false,
      );
    }
    seenFactIds.add(fact.factId);
  }

  if (result.missingFields.some((field) => !FACT_FIELD_SET.has(field))) {
    throw new DesignDomainError(
      'DESIGN_CAPABILITY_INVALID_OUTPUT',
      'Product understanding returned unknown missing field.',
      false,
    );
  }
  if (result.intelligence !== undefined) {
    normalizeAndValidateProductIntelligenceV2({
      raw: result.intelligence,
      allowedMediaIds: pinnedRefs.map((ref) => ref.mediaId),
      canonicalFacts: result.facts,
    });
  }
}

function validateCampaignPlan(
  plan: DesignCampaignPlan,
  generationId: string,
  slots: readonly StoredSlotRecord[],
): void {
  if (plan.generationId !== generationId || plan.assets.length !== slots.length) {
    throw new DesignDomainError(
      'DESIGN_CAPABILITY_INVALID_OUTPUT',
      'Campaign plan does not match admitted generation slots.',
      false,
    );
  }
  for (const [index, slot] of slots.entries()) {
    const asset = plan.assets[index];
    if (
      !asset
      || asset.slotId !== slot.id
      || asset.requestedRole !== slot.requestedRole
      || asset.effectiveRole !== slot.effectiveRole
      || asset.requiredObjects.length === 0
      || asset.requiredObjects.some((obj) => !obj.name.trim() || !Number.isInteger(obj.count) || obj.count < 1)
    ) {
      throw new DesignDomainError(
        'DESIGN_CAPABILITY_INVALID_OUTPUT',
        'Campaign plan slot order, role pair, or required objects invalid.',
        false,
      );
    }
  }
}

function validateCompiledSpec(
  spec: ImageGenerationSpec,
  generationId: string,
  slot: StoredSlotRecord,
  maxPromptBytes: number,
): void {
  if (
    spec.generationId !== generationId
    || spec.slotId !== slot.id
    || spec.requestedRole !== slot.requestedRole
    || spec.effectiveRole !== slot.effectiveRole
    || Buffer.byteLength(spec.prompt.text, 'utf8') > maxPromptBytes
    || textDigest(spec.prompt.text) !== spec.prompt.textDigest
    || specDigest(spec) !== spec.specDigest
    || spec.bindings.length === 0
  ) {
    throw new DesignDomainError(
      'DESIGN_CAPABILITY_INVALID_OUTPUT',
      'Compiled image spec failed digest or constraint validation.',
      false,
    );
  }
}

function buildFallbackEvidence(
  generation: StoredGenerationRecord,
  purpose: string,
): DesignInvocationEvidence {
  const prov = generation.frozenContext.profile.provenance;
  return {
    executionId: `exec_${purpose}_${generation.id.slice(0, 8)}`,
    provider: prov.provider,
    model: `${prov.provider}-design`,
    modelRevision: prov.modelVersion,
    adapterVersion: 'design_orchestrator_v1',
    templateVersion: prov.promptVersion,
    inputDigest: prov.inputDigest,
    outputDigest: generation.planDigest ?? generation.snapshotDigest,
    startedAt: prov.createdAt,
    latencyMs: 0,
    simulated: prov.simulated,
    configurationVersion: prov.configurationVersion,
  };
}

/**
 * Asynchronous Design Generation orchestrator & lease recovery actor.
 * Supports ANALYSIS and CAMPAIGN jobs with durable staging/submit intents,
 * planning checkpoints, cancel fencing, and OUTCOME_UNKNOWN guards.
 */
export class DesignJobOrchestrator implements DesignJobOrchestratorPort {
  private readonly now: () => Date;
  private readonly leaseDurationMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly workerPollIntervalMs: number;
  private readonly workerMaxPollAttempts: number;
  private readonly maxOutputDownloadRetries: number;
  private readonly inferenceDefaultsOverride?: {
    readonly steps: number;
    readonly sampler: string;
    readonly scheduler: string;
    readonly guidance: number;
  };
  private readonly logger?: DesignAssetLifecycleLogger;
  private readonly referenceAssessor?: DesignReferenceAssessorPort;
  private readonly referenceSelectionOptions?: ReferenceSelectionOptions;
  private readonly onAnalysisDiagnostic?: (event: DesignAnalysisDiagnosticEvent) => void;
  private readonly planningEvidenceByGeneration = new Map<string, DesignInvocationEvidence>();
  private readonly copyEvidenceByGeneration = new Map<string, DesignInvocationEvidence>();

  constructor(
    private readonly store: DesignGenerationStore,
    private readonly media: DesignMediaPort,
    private readonly ai: DesignAiCapabilitiesPort,
    private readonly worker: DesignWorkerPort,
    options: DesignJobOrchestratorOptions = {},
  ) {
    this.now = options.clock ?? (() => new Date());
    this.leaseDurationMs = options.leaseDurationMs ?? LEASE_DURATION_MS;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.workerPollIntervalMs = Math.max(0, options.workerPollIntervalMs ?? DEFAULT_WORKER_POLL_INTERVAL_MS);
    this.workerMaxPollAttempts = Math.max(1, options.workerMaxPollAttempts ?? DEFAULT_WORKER_MAX_POLL_ATTEMPTS);
    this.maxOutputDownloadRetries = Math.max(
      0,
      options.maxOutputDownloadRetries ?? DEFAULT_MAX_OUTPUT_DOWNLOAD_RETRIES,
    );
    this.inferenceDefaultsOverride = options.inferenceDefaults;
    this.logger = options.logger;
    this.referenceAssessor = options.referenceAssessor;
    this.referenceSelectionOptions = options.referenceSelectionOptions;
    this.onAnalysisDiagnostic = options.onAnalysisDiagnostic;
  }

  async processNext(): Promise<boolean> {
    const claimedAt = this.now();
    const leaseToken = randomUUID();
    const leaseExpiresAt = new Date(claimedAt.getTime() + this.leaseDurationMs);
    const job = await this.store.claimNextDueJob(claimedAt, leaseToken, leaseExpiresAt);
    if (!job) return false;

    if (job.operation === 'ANALYSIS') {
      await this.executeAnalysis(job, leaseToken);
    } else if (job.operation === 'CAMPAIGN') {
      await this.executeCampaign(job, leaseToken);
    } else if (job.operation === 'ASSET_REGEN') {
      await this.executeAssetRegen(job, leaseToken);
    } else if (job.operation === 'CONTENT_REGEN') {
      await this.executeContentRegen(job, leaseToken);
    }
    return true;
  }

  async recoverInterruptedJobs(now: Date = this.now()): Promise<number> {
    const expiredJobs = await this.store.listExpiredLeasedJobs(now);
    let recovered = 0;

    for (const expired of expiredJobs) {
      let inspectionOutcome:
        | { readonly kind: 'outcome_unknown'; readonly attemptId: string }
        | { readonly kind: 'worker_failed'; readonly attemptId: string; readonly code: string; readonly retryable: boolean }
        | { readonly kind: 'resume_worker_attempt'; readonly attemptId: string; readonly receipt: DesignWorkerReceipt }
        | { readonly kind: 'reconcile_unavailable'; readonly attemptId: string; readonly code: string; readonly retryable: boolean }
        | { readonly kind: 'pre_submit' }
        | undefined;

      if (
        expired.state === 'RUNNING'
        && (expired.operation === 'CAMPAIGN' || expired.operation === 'ASSET_REGEN')
      ) {
        const attempts = await this.store.listAttemptsByJob(expired.id);
        const inflight = attempts.find(
          (item) => item.state === 'SUBMITTING' || item.state === 'RUNNING',
        );
        if (inflight && inflight.workerEpoch) {
          try {
            const status = await this.worker.readJob({
              attemptId: inflight.id,
              workerEpoch: inflight.workerEpoch,
            });
            const receiptValid =
              status.receipt.workerEpoch === inflight.workerEpoch
              && status.receipt.attemptId === inflight.id
              && (!inflight.requestDigest || status.receipt.requestDigest === inflight.requestDigest)
              && (!inflight.specDigest || status.receipt.specDigest === inflight.specDigest);

            if (!receiptValid) {
              inspectionOutcome = { kind: 'outcome_unknown', attemptId: inflight.id };
            } else if (
              status.state === 'QUEUED'
              || status.state === 'RUNNING'
              || status.state === 'SUCCEEDED'
            ) {
              inspectionOutcome = {
                kind: 'resume_worker_attempt',
                attemptId: inflight.id,
                receipt: status.receipt,
              };
            } else if (status.state === 'FAILED') {
              inspectionOutcome = {
                kind: 'worker_failed',
                attemptId: inflight.id,
                code: status.error.code,
                retryable: status.error.retryable,
              };
            } else {
              inspectionOutcome = { kind: 'outcome_unknown', attemptId: inflight.id };
            }
          } catch (error) {
            const meta = readErrorMeta(error);
            if (meta.outcomeUnknown) {
              inspectionOutcome = { kind: 'outcome_unknown', attemptId: inflight.id };
            } else {
              inspectionOutcome = {
                kind: 'reconcile_unavailable',
                attemptId: inflight.id,
                code: meta.code,
                retryable: meta.retryable,
              };
            }
          }
        } else {
          inspectionOutcome = { kind: 'pre_submit' };
        }
      }

      const applied = await this.store.transaction(async (tx) => {
        const locked = await tx.lockJob(expired.id);
        if (
          !locked
          || (locked.state !== 'RUNNING' && locked.state !== 'CANCEL_PENDING')
          || locked.leaseToken !== expired.leaseToken
          || !locked.leaseExpiresAt
          || locked.leaseExpiresAt.getTime() > now.getTime()
        ) {
          return false;
        }

        if (locked.state === 'CANCEL_PENDING') {
          await this.settleCancelledInTx(tx, locked, now);
          return true;
        }

        if (locked.operation === 'ANALYSIS') {
          const retryable = locked.attempt < locked.maxAttempts;
          await tx.transitionJobState({
            jobId: locked.id,
            expectedRevision: locked.revision,
            state: retryable ? 'FAILED_RETRYABLE' : 'FAILED_FINAL',
            stage: null,
            leaseToken: null,
            leaseExpiresAt: null,
            errorCode: 'DESIGN_WORKER_UNAVAILABLE',
            errorMessage: 'Analysis job lease expired before completion.',
            errorRetryable: retryable,
            completedAt: retryable ? null : now,
            updatedAt: now,
          });
          return true;
        }

        const attempts = await tx.listAttemptsByJob(locked.id);
        if (inspectionOutcome?.kind === 'resume_worker_attempt') {
          const targetAttempt = attempts.find((a) => a.id === inspectionOutcome.attemptId);
          const canResume = locked.attempt < locked.maxAttempts;
          if (targetAttempt && canResume) {
            await tx.updateAttemptState({
              attemptId: targetAttempt.id,
              state: 'RUNNING',
              workerRemoteId: inspectionOutcome.receipt.remoteId,
              receiptExpiresAt: new Date(inspectionOutcome.receipt.receiptExpiresAt),
              leaseToken: null,
              leaseExpiresAt: null,
              updatedAt: now,
            });
            await tx.transitionJobState({
              jobId: locked.id,
              expectedRevision: locked.revision,
              state: 'QUEUED',
              stage: null,
              leaseToken: null,
              leaseExpiresAt: null,
              nextRunAt: null,
              errorCode: null,
              errorMessage: null,
              errorRetryable: null,
              updatedAt: now,
            });
            return true;
          }
        }

        if (inspectionOutcome?.kind === 'reconcile_unavailable') {
          const canRetryReconcile = locked.attempt < locked.maxAttempts;
          await tx.transitionJobState({
            jobId: locked.id,
            expectedRevision: locked.revision,
            state: canRetryReconcile ? 'FAILED_RETRYABLE' : 'FAILED_FINAL',
            stage: null,
            leaseToken: null,
            leaseExpiresAt: null,
            errorCode: inspectionOutcome.code,
            errorMessage: 'Worker unavailable during expired-lease reconciliation; existing attempt retained.',
            errorRetryable: canRetryReconcile,
            completedAt: canRetryReconcile ? null : now,
            updatedAt: now,
          });
          return true;
        }

        if (inspectionOutcome?.kind === 'outcome_unknown') {
          const targetAttempt = attempts.find((a) => a.id === inspectionOutcome.attemptId);
          const jobState = locked.attempt < locked.maxAttempts ? 'FAILED_RETRYABLE' : 'FAILED_FINAL';
          if (targetAttempt) {
            await tx.updateAttemptState({
              attemptId: targetAttempt.id,
              state: 'OUTCOME_UNKNOWN',
              errorCode: 'DESIGN_WORKER_OUTCOME_UNKNOWN',
              errorRetryable: false,
              updatedAt: now,
            });
            if (locked.generationId) {
              const slots = await tx.listSlotsByGeneration(locked.generationId);
              const slot = slots.find((s) => s.id === targetAttempt.slotId);
              if (slot && (slot.jobState === 'RUNNING' || slot.jobState === 'QUEUED' || slot.jobState === 'VERIFYING')) {
                const nextSlotState =
                  jobState === 'FAILED_FINAL' && locked.operation === 'ASSET_REGEN' && slot.currentVersionId
                    ? 'READY'
                    : jobState;
                await tx.updateSlotState({
                  slotId: slot.id,
                  expectedRevision: slot.revision,
                  jobState: nextSlotState,
                  updatedAt: now,
                });
              }
            }
          }
          await tx.transitionJobState({
            jobId: locked.id,
            expectedRevision: locked.revision,
            state: jobState,
            stage: null,
            leaseToken: null,
            leaseExpiresAt: null,
            errorCode: 'DESIGN_WORKER_OUTCOME_UNKNOWN',
            errorMessage: 'Worker epoch or receipt changed while attempt was in flight.',
            errorRetryable: false,
            completedAt: jobState === 'FAILED_FINAL' ? now : null,
            updatedAt: now,
          });
          return true;
        }

        const canRetry = locked.attempt < locked.maxAttempts;
        for (const attempt of attempts) {
          if (attempt.state === 'STAGING' || attempt.state === 'SUBMITTING' || attempt.state === 'RUNNING') {
            await tx.updateAttemptState({
              attemptId: attempt.id,
              state: canRetry ? 'FAILED_RETRYABLE' : 'FAILED_FINAL',
              errorCode: 'DESIGN_WORKER_UNAVAILABLE',
              errorRetryable: canRetry,
              updatedAt: now,
            });
          }
        }

        if (locked.generationId) {
          const generation = await tx.lockGeneration(locked.generationId);
          if (locked.operation === 'CAMPAIGN') {
            const slots = await tx.listSlotsByGeneration(locked.generationId);
            for (const slot of slots) {
              if (slot.jobState === 'RUNNING' || slot.jobState === 'VERIFYING') {
                await tx.updateSlotState({
                  slotId: slot.id,
                  expectedRevision: slot.revision,
                  jobState: canRetry ? 'FAILED_RETRYABLE' : 'FAILED_FINAL',
                  updatedAt: now,
                });
              }
            }
            if (generation && generation.contentStatus === 'RUNNING') {
              await tx.updateGenerationOutcome({
                generationId: generation.id,
                initialOutcome: generation.initialOutcome,
                contentStatus: canRetry ? 'FAILED_RETRYABLE' : 'FAILED_FINAL',
                updatedAt: now,
              });
            }
          } else if (locked.operation === 'ASSET_REGEN' && locked.slotId) {
            const slot = await tx.findSlotById(locked.slotId);
            if (slot && (slot.jobState === 'QUEUED' || slot.jobState === 'RUNNING' || slot.jobState === 'VERIFYING')) {
              await tx.updateSlotState({
                slotId: slot.id,
                expectedRevision: slot.revision,
                jobState: canRetry ? 'FAILED_RETRYABLE' : (slot.currentVersionId ? 'READY' : 'FAILED_FINAL'),
                updatedAt: now,
              });
            }
          } else if (locked.operation === 'CONTENT_REGEN' && generation) {
            if (generation.contentStatus === 'QUEUED' || generation.contentStatus === 'RUNNING') {
              const latestContent = await tx.findLatestContentVersion(generation.id);
              await tx.updateGenerationOutcome({
                generationId: generation.id,
                initialOutcome: generation.initialOutcome,
                contentStatus: canRetry ? 'FAILED_RETRYABLE' : (latestContent ? 'READY' : 'FAILED_FINAL'),
                updatedAt: now,
              });
            }
          }
        }

        await tx.transitionJobState({
          jobId: locked.id,
          expectedRevision: locked.revision,
          state: canRetry ? 'FAILED_RETRYABLE' : 'FAILED_FINAL',
          stage: null,
          leaseToken: null,
          leaseExpiresAt: null,
          errorCode: 'DESIGN_WORKER_UNAVAILABLE',
          errorMessage: 'Job lease expired before completion.',
          errorRetryable: canRetry,
          completedAt: canRetry ? null : now,
          updatedAt: now,
        });
        return true;
      });

      if (applied) {
        recovered += 1;
      }
    }

    return recovered;
  }

  private emitAnalysisDiagnostic(event: DesignAnalysisDiagnosticEvent): void {
    if (this.onAnalysisDiagnostic) {
      try {
        this.onAnalysisDiagnostic(event);
      } catch {
        // Diagnostics observer must never break job settlement.
      }
    }
    try {
      this.logger?.info?.(
        'design_product_understanding_analysis',
        event as unknown as Record<string, unknown>,
      );
    } catch {
      // Ignore logger errors.
    }
  }

  private async executeAnalysis(job: StoredJobRecord, leaseToken: string): Promise<void> {
    const startedMs = Date.now();
    const queueDurationMs = Math.max(0, (job.startedAt?.getTime() ?? startedMs) - job.createdAt.getTime());
    let mediaPreparationDurationMs = 0;
    let selectionDurationMs = 0;
    let providerInferenceDurationMs: number | null = null;
    let validationDurationMs: number | null = null;
    let providerRequestCount = 0;
    let selectionResult: ReferenceSelectionResult | null = null;
    let analysisId: string | null = null;
    let provenance: DesignInvocationEvidence | null = null;
    let submittedCount = 0;

    try {
      const campaign = await this.store.findCampaignById(job.campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Campaign not found.', false);
      }
      const product = await this.store.findProductByProject(campaign.projectId);
      if (!product) {
        throw new DesignDomainError('NOT_FOUND', 'Product not found.', false);
      }
      const pinnedRefs = await this.store.listPinnedReferences('ANALYSIS', job.id);
      submittedCount = pinnedRefs.length;
      if (pinnedRefs.length === 0) {
        throw new DesignDomainError('DESIGN_REFERENCE_REQUIRED', 'Pinned references missing.', false);
      }

      const mediaPrepStart = Date.now();
      const loadedEntries = new Array<{
        readonly ref: StoredPinnedReferenceRecord;
        readonly attachment: DesignAiAttachment;
        readonly binary: DesignAiAttachmentBinary;
      }>(pinnedRefs.length);
      const downloadConcurrency = Math.max(1, Math.min(4, pinnedRefs.length));
      let nextDownload = 0;
      let downloadError: unknown;
      await Promise.all(
        Array.from({ length: downloadConcurrency }, async () => {
          while (downloadError === undefined) {
            const idx = nextDownload;
            nextDownload += 1;
            if (idx >= pinnedRefs.length) return;
            const ref = pinnedRefs[idx]!;
            try {
              const bytes = await this.media.readAndVerifyPrivateBlob({
                storageKey: ref.storageKey,
                mimeType: ref.mimeType,
                expectedSha256: ref.derivativeSha256,
              });
              const attachmentId = `att_${ref.ordinal}_${ref.mediaId.slice(0, 8)}`;
              loadedEntries[idx] = {
                ref,
                attachment: {
                  mediaId: ref.mediaId,
                  attachmentId,
                  sha256: ref.derivativeSha256,
                  mime: ref.mimeType,
                  width: ref.width,
                  height: ref.height,
                  sizeBytes: ref.sizeBytes,
                },
                binary: {
                  attachmentId,
                  mime: ref.mimeType,
                  sha256: ref.derivativeSha256,
                  bytes,
                },
              };
            } catch (error) {
              if (downloadError === undefined) downloadError = error;
              return;
            }
          }
        }),
      );
      if (downloadError !== undefined) throw downloadError;
      mediaPreparationDurationMs = Date.now() - mediaPrepStart;

      // Lightweight CPU-based reference assessment & automatic selection (1-2 representative images).
      const selectionStart = Date.now();
      const candidateInputs = new Array<ReferenceCandidateInput>(loadedEntries.length);
      const assessConcurrency = Math.max(1, Math.min(4, loadedEntries.length));
      let nextAssess = 0;
      await Promise.all(
        Array.from({ length: assessConcurrency }, async () => {
          while (true) {
            const idx = nextAssess;
            nextAssess += 1;
            if (idx >= loadedEntries.length) return;
            const entry = loadedEntries[idx]!;
            if (this.referenceAssessor) {
              const assessed = await this.referenceAssessor.assessReference({
                mediaId: entry.ref.mediaId,
                sourceSha256: entry.ref.sourceSha256,
                derivativeSha256: entry.ref.derivativeSha256,
                mimeType: entry.ref.mimeType,
                bytes: entry.binary.bytes,
              });
              candidateInputs[idx] = {
                mediaId: entry.ref.mediaId,
                ordinal: entry.ref.ordinal,
                sourceSha256: entry.ref.sourceSha256,
                derivativeSha256: entry.ref.derivativeSha256,
                isPrimary: entry.ref.isPrimary,
                status: assessed.status,
                features: assessed.features,
                errorDetail: assessed.errorDetail,
              };
            } else {
              // Deterministic metadata-only fallback for direct unit harnesses that omit Sharp assessor.
              const format = entry.ref.mimeType === 'image/png'
                ? 'png'
                : entry.ref.mimeType === 'image/webp'
                  ? 'webp'
                  : 'jpeg';
              candidateInputs[idx] = {
                mediaId: entry.ref.mediaId,
                ordinal: entry.ref.ordinal,
                sourceSha256: entry.ref.sourceSha256,
                derivativeSha256: entry.ref.derivativeSha256,
                isPrimary: entry.ref.isPrimary,
                status: entry.ref.width >= 1 && entry.ref.height >= 1 ? 'ASSESSED' : 'INVALID_IMAGE',
                features: entry.ref.width >= 1 && entry.ref.height >= 1
                  ? {
                    width: entry.ref.width,
                    height: entry.ref.height,
                    format,
                    laplacianVariance: 300,
                    meanLuminance: 128,
                    stdLuminance: 40,
                    centerMeanLuminance: 128,
                    centerStdLuminance: 40,
                    p05Luminance: 25,
                    p95Luminance: 230,
                    darkPixelRatio: 0.05,
                    brightPixelRatio: 0.05,
                    luminanceHistogram: [0.1, 0.1, 0.15, 0.15, 0.15, 0.15, 0.1, 0.1],
                    pHash64: entry.ref.sourceSha256.slice(0, 16),
                    cached: false,
                  }
                  : undefined,
              };
            }
          }
        }),
      );

      selectionResult = selectProductUnderstandingReferences(
        candidateInputs,
        this.referenceSelectionOptions,
      );
      selectionDurationMs = Date.now() - selectionStart;

      if (selectionResult.selectedMediaIds.length === 0) {
        throw new DesignDomainError(
          'DESIGN_REFERENCE_REQUIRED',
          'No valid or suitable product reference image is available for analysis.',
          false,
        );
      }

      const entryByMediaId = new Map(loadedEntries.map((entry) => [entry.ref.mediaId, entry]));
      const selectedEntries = selectionResult.selectedMediaIds.map((id) => entryByMediaId.get(id)!);
      const selectedPinnedRefs = selectedEntries.map((entry) => entry.ref);
      const selectedAttachments = selectedEntries.map((entry) => entry.attachment);
      const selectedBinaries = selectedEntries.map((entry) => entry.binary);

      const active = await this.checkActiveOrCancel(job.id, leaseToken);
      if (!active) {
        this.emitAnalysisDiagnostic({
          event: 'design_product_understanding_analysis',
          jobId: job.id,
          campaignId: campaign.id,
          analysisId: null,
          algorithmVersion: selectionResult.algorithmVersion,
          inputFingerprint: selectionResult.inputFingerprint,
          submittedReferenceCount: selectionResult.submittedReferenceCount,
          eligibleReferenceCount: selectionResult.eligibleReferenceCount,
          selectedReferenceCount: selectionResult.selectedMediaIds.length,
          selectedMediaIds: selectionResult.selectedMediaIds,
          excludedCandidates: selectionResult.candidates
            .filter((c) => !c.selected)
            .map((c) => ({ mediaId: c.mediaId, reason: c.exclusionReason })),
          providerRequestCount: 0,
          queueDurationMs,
          mediaPreparationDurationMs,
          selectionDurationMs,
          providerInferenceDurationMs: null,
          validationDurationMs: null,
          endToEndDurationMs: Date.now() - startedMs,
          provider: null,
          model: null,
          simulated: null,
          usage: null,
          outcome: 'CANCELLED',
          errorCode: null,
        });
        return;
      }

      analysisId = randomUUID();
      const campaignPrimaryRef = pinnedRefs.find((ref) => ref.isPrimary) ?? pinnedRefs[0]!;
      // Keep identityDigest bound to ALL campaign pinned references (1-10) so adding/removing/replacing
      // any reference in the library continues to invalidate stale analyses cleanly.
      const pinnedIdentityDigest = identityDigest({
        product,
        primaryMediaId: campaignPrimaryRef.isPrimary ? campaignPrimaryRef.mediaId : campaign.primaryMediaId,
        references: pinnedRefs.map((ref) => ({ mediaId: ref.mediaId, sha256: ref.sourceSha256 })),
        locale: campaign.settings.locale,
      });

      const inputWithoutDigest = {
        analysisId,
        locale: campaign.settings.locale,
        product,
        primaryMediaId: selectedPinnedRefs[0]!.mediaId,
        references: selectedAttachments,
      };
      const analysisController = new AbortController();
      const heartbeatIntervalMs = Math.max(10_000, Math.floor(this.leaseDurationMs / 3));
      const heartbeat = setInterval(() => {
        void this.store.transaction(async (tx) => {
          const lockedJob = await tx.lockJob(job.id);
          if (!lockedJob) {
            analysisController.abort();
            return;
          }
          const now = this.now();
          if (lockedJob.state === 'CANCEL_PENDING') {
            analysisController.abort();
            return;
          }
          if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== leaseToken) {
            analysisController.abort();
            return;
          }
          await tx.transitionJobState({
            jobId: lockedJob.id,
            expectedRevision: lockedJob.revision,
            state: 'RUNNING',
            stage: lockedJob.stage,
            leaseExpiresAt: new Date(now.getTime() + this.leaseDurationMs),
            updatedAt: now,
          });
        }).catch(() => undefined);
      }, heartbeatIntervalMs);
      heartbeat.unref?.();

      let result: Awaited<ReturnType<DesignAiCapabilitiesPort['understandProduct']>>;
      const providerStart = Date.now();
      providerRequestCount = 1;
      try {
        result = await this.ai.understandProduct(
          {
            ...inputWithoutDigest,
            inputDigest: canonicalDigest(inputWithoutDigest),
          },
          selectedBinaries,
          { jobId: job.id, ownerScope: campaign.projectId, signal: analysisController.signal },
        );
      } finally {
        clearInterval(heartbeat);
        providerInferenceDurationMs = Date.now() - providerStart;
      }
      provenance = result.provenance;

      // Validate strictly against ONLY the selected references actually transmitted to the VLM (E02, VI-05, VI-06).
      const validationStart = Date.now();
      validateUnderstandingResult(result, analysisId, selectedPinnedRefs);
      validationDurationMs = Date.now() - validationStart;

      let settledOutcome: 'SUCCEEDED' | 'CANCELLED' = 'SUCCEEDED';
      const resolvedAnalysisId = analysisId;
      await this.store.transaction(async (tx) => {
        const lockedJob = await tx.lockJob(job.id);
        if (!lockedJob) return;
        const now = this.now();

        if (lockedJob.state === 'CANCEL_PENDING') {
          settledOutcome = 'CANCELLED';
          await this.settleCancelledInTx(tx, lockedJob, now);
          return;
        }
        if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== leaseToken) {
          settledOutcome = 'CANCELLED';
          return;
        }

        await tx.insertAnalysis({
          id: resolvedAnalysisId,
          campaignId: campaign.id,
          sourceDraftRevision: Math.max(1, campaign.revision),
          identityDigest: pinnedIdentityDigest,
          facts: result.facts,
          privateReferences: result.references,
          missingFields: result.missingFields,
          invocationEvidence: result.provenance,
          intelligence: result.intelligence ?? null,
          createdAt: now,
        });

        await tx.transitionJobState({
          jobId: lockedJob.id,
          expectedRevision: lockedJob.revision,
          state: 'SUCCEEDED',
          stage: null,
          leaseToken: null,
          leaseExpiresAt: null,
          resultAnalysisId: resolvedAnalysisId,
          errorCode: null,
          errorMessage: null,
          errorRetryable: null,
          completedAt: now,
          updatedAt: now,
        });
      });

      this.emitAnalysisDiagnostic({
        event: 'design_product_understanding_analysis',
        jobId: job.id,
        campaignId: campaign.id,
        analysisId: resolvedAnalysisId,
        algorithmVersion: selectionResult.algorithmVersion,
        inputFingerprint: selectionResult.inputFingerprint,
        submittedReferenceCount: selectionResult.submittedReferenceCount,
        eligibleReferenceCount: selectionResult.eligibleReferenceCount,
        selectedReferenceCount: selectionResult.selectedMediaIds.length,
        selectedMediaIds: selectionResult.selectedMediaIds,
        excludedCandidates: selectionResult.candidates
          .filter((c) => !c.selected)
          .map((c) => ({ mediaId: c.mediaId, reason: c.exclusionReason })),
        providerRequestCount,
        queueDurationMs,
        mediaPreparationDurationMs,
        selectionDurationMs,
        providerInferenceDurationMs,
        validationDurationMs,
        endToEndDurationMs: Date.now() - startedMs,
        provider: provenance.provider,
        model: provenance.model,
        simulated: provenance.simulated,
        usage: provenance.usage
          ? {
              ...(provenance.usage.inputTokens !== undefined ? { inputTokens: provenance.usage.inputTokens } : {}),
              ...(provenance.usage.outputTokens !== undefined ? { outputTokens: provenance.usage.outputTokens } : {}),
              ...(provenance.usage.inputTokens !== undefined && provenance.usage.outputTokens !== undefined
                ? { totalTokens: provenance.usage.inputTokens + provenance.usage.outputTokens }
                : {}),
            }
          : null,
        analysisVersion: result.intelligence?.diagnostics?.representationVersion ?? null,
        promptVersion: provenance.templateVersion ?? null,
        schemaVersion: result.intelligence?.schemaVersion ?? null,
        finishReason: 'stop',
        validationResult: 'PASSED',
        normalizationResult: result.intelligence?.diagnostics?.fidelityNormalizationMode ?? null,
        omittedDerivedCount: result.intelligence?.diagnostics?.omittedDerivedCount ?? 0,
        failureClassification: null,
        outcome: settledOutcome,
        errorCode: null,
      });
    } catch (error) {
      const meta = readErrorMeta(error);
      const failureMeta = error instanceof DesignCapabilityError ? error.providerMeta : undefined;
      this.emitAnalysisDiagnostic({
        event: 'design_product_understanding_analysis',
        jobId: job.id,
        campaignId: job.campaignId,
        analysisId,
        algorithmVersion: selectionResult?.algorithmVersion ?? 'lightweight-ref-select.v1',
        inputFingerprint: selectionResult?.inputFingerprint ?? null,
        submittedReferenceCount: selectionResult?.submittedReferenceCount ?? submittedCount,
        eligibleReferenceCount: selectionResult?.eligibleReferenceCount ?? 0,
        selectedReferenceCount: selectionResult?.selectedMediaIds.length ?? 0,
        selectedMediaIds: selectionResult?.selectedMediaIds ?? [],
        excludedCandidates: selectionResult
          ? selectionResult.candidates
            .filter((c) => !c.selected)
            .map((c) => ({ mediaId: c.mediaId, reason: c.exclusionReason }))
          : [],
        providerRequestCount,
        queueDurationMs,
        mediaPreparationDurationMs,
        selectionDurationMs,
        providerInferenceDurationMs,
        validationDurationMs,
        endToEndDurationMs: Date.now() - startedMs,
        provider: provenance?.provider ?? failureMeta?.provider ?? null,
        model: provenance?.model ?? failureMeta?.model ?? null,
        simulated: provenance?.simulated ?? (failureMeta ? false : null),
        usage: provenance?.usage ?? failureMeta?.usage ?? null,
        analysisVersion: failureMeta?.schemaVersion ? 'celr.v2.1' : null,
        promptVersion: provenance?.templateVersion ?? failureMeta?.promptVersion ?? null,
        promptSha256: failureMeta?.promptSha256 ?? null,
        schemaVersion: failureMeta?.schemaVersion ?? null,
        httpStatus: failureMeta?.httpStatus ?? null,
        finishReason: failureMeta?.finishReason ?? null,
        maxOutputTokens: failureMeta?.maxOutputTokens ?? null,
        providerRequestId: failureMeta?.providerRequestId ?? null,
        validationResult: validationDurationMs !== null ? 'FAILED' : 'NOT_RUN',
        normalizationResult: failureMeta ? 'failed' : null,
        omittedDerivedCount: failureMeta?.omittedDerivedCount ?? null,
        failureClassification:
          failureMeta?.failureClassification
          ?? (meta.code === 'RATE_LIMITED' ? 'provider_http_429' : 'persistence_failure'),
        outcome: 'FAILED',
        errorCode: meta.code,
      });
      await this.failJobWithCas(job.id, leaseToken, error, 'Product analysis failed.');
    }
  }

  private async executeAssetRegen(job: StoredJobRecord, leaseToken: string): Promise<void> {
    if (!job.generationId || !job.slotId) {
      await this.failJobWithCas(
        job.id,
        leaseToken,
        new DesignDomainError('NOT_FOUND', 'Generation or slot ID missing on ASSET_REGEN job.', false),
        'Slot regeneration failed.',
      );
      return;
    }

    try {
      const campaign = await this.store.findCampaignById(job.campaignId);
      const generation = campaign
        ? await this.store.findGenerationById(campaign.id, job.generationId)
        : undefined;
      const slot = await this.store.findSlotById(job.slotId);
      if (!campaign || !generation || !slot || slot.generationId !== generation.id) {
        throw new DesignDomainError('NOT_FOUND', 'Campaign, generation, or slot not found.', false);
      }
      if (!generation.plan || !generation.planDigest) {
        throw new DesignDomainError('DESIGN_ARTIFACT_NOT_ELIGIBLE', 'Generation plan is missing.', false);
      }

      const pinnedRefs = await this.store.listPinnedReferences('GENERATION', generation.id);
      if (pinnedRefs.length === 0) {
        throw new DesignDomainError('DESIGN_REFERENCE_REQUIRED', 'Pinned generation references missing.', false);
      }

      if (!(await this.checkActiveOrCancel(job.id, leaseToken))) return;

      const [health, capabilities] = await Promise.all([
        this.worker.getHealth(),
        this.worker.getCapabilities(),
      ]);
      if (!health.ready || !capabilities.ready || capabilities.profiles.length === 0) {
        throw new DesignDomainError('DESIGN_WORKER_UNAVAILABLE', 'Image worker is not ready.', true);
      }
      const profile = this.pickWorkerProfile(capabilities.profiles);
      const refBytesByMediaId = new Map<string, Uint8Array>();
      for (const ref of pinnedRefs) {
        const bytes = await this.media.readAndVerifyPrivateBlob({
          storageKey: ref.storageKey,
          mimeType: ref.mimeType,
          expectedSha256: ref.derivativeSha256,
        });
        refBytesByMediaId.set(ref.mediaId, bytes);
      }

      const primaryRef = pinnedRefs.find((ref) => ref.isPrimary) ?? pinnedRefs[0]!;
      const orderedRefs = [
        primaryRef,
        ...pinnedRefs.filter((ref) => ref.mediaId !== primaryRef.mediaId),
      ].slice(0, Math.min(2, profile.maxReferences));

      const existingAttempts = await this.store.listAttemptsBySlot(slot.id);
      const nextAttemptNo = existingAttempts.length + 1;
      const adaptiveSnapshot = readAdaptiveExecutionSnapshot(generation.plan);
      const adaptiveImage = adaptiveSnapshot?.images.find((img) => img.slotId === slot.id) ?? null;
      const pinnedRefsByMediaId = new Map(pinnedRefs.map((ref) => [ref.mediaId, ref]));

      // S3-P03C: Check for a pre-compiled QUEUED targeted regeneration attempt (immutable refinement provenance).
      const queuedRegenAttempt = [...existingAttempts]
        .reverse()
        .find((a) => a.jobId === job.id && a.state === 'QUEUED') ?? null;
      const rawTargeted = queuedRegenAttempt?.provenance?.targetedRegeneration as
        | TargetedRegenerationPlan
        | undefined;
      const targetedRegeneration =
        rawTargeted?.schemaVersion === TARGETED_REGENERATION_PROVENANCE_VERSION
          ? rawTargeted
          : null;

      await this.runWorkerSlotAttempt({
        mode: 'ASSET_REGEN',
        jobId: job.id,
        leaseToken,
        campaign,
        generation,
        plan: generation.plan,
        planDigest: generation.planDigest,
        slot,
        seed: targetedRegeneration
          ? targetedRegeneration.seed
          : adaptiveImage
            ? adaptiveImage.generationSettings.seed
            : 100 + slot.ordinal + nextAttemptNo,
        profile,
        workerEpoch: capabilities.workerEpoch,
        workerRuntimeRevision: profile.runtimeRevision,
        orderedRefs,
        pinnedRefsByMediaId,
        refBytesByMediaId,
        adaptiveSnapshot,
        adaptiveImage,
        queuedAttemptId: queuedRegenAttempt?.id ?? null,
        targetedRegeneration,
      });
    } catch (error) {
      if (error instanceof FencedJobError) {
        if (error.cancelRequested) {
          await this.finalizeCancelledIfPending(job.id);
        }
        return;
      }
      await this.failJobWithCas(job.id, leaseToken, error, 'Slot regeneration failed.');
    }
  }

  private async generateGroundedMarketingCopy(params: {
    readonly jobId: string;
    readonly ownerScope: string;
    readonly generation: StoredGenerationRecord;
    readonly plan: DesignCampaignPlan;
    readonly adaptiveSnapshot: AdaptiveExecutionSnapshot | null;
    readonly rewriteIntent?: MarketingCopyRewriteIntent;
    readonly instruction?: string | null;
    readonly previousCopy?: DesignCopyFields | null;
    readonly bypassCache: boolean;
  }): Promise<{
    readonly fields: DesignCopyFields;
    readonly factIds: readonly string[];
    readonly promptDigest: string;
    readonly provenance: DesignInvocationEvidence;
  }> {
    const {
      jobId,
      ownerScope,
      generation,
      plan,
      adaptiveSnapshot,
      rewriteIntent,
      instruction,
      previousCopy,
      bypassCache,
    } = params;
    const effectiveCreativeBrief =
      generation.settings.creativeBrief?.trim()
      || generation.frozenContext.settings.creativeBrief?.trim()
      || null;
    const themeId = adaptiveSnapshot?.themeId ?? generation.frozenContext.settings.themeId;
    const resolvedBrief = resolveMarketingBriefContext({
      profileFacts: generation.frozenContext.profile.facts,
      objective: generation.frozenContext.settings.objective,
      themeId,
      creativeBrief: effectiveCreativeBrief,
    });

    let validationFeedback: readonly string[] | null = null;

    for (let attempt = 0; attempt <= MAX_COPY_GROUNDING_REPAIR_ATTEMPTS; attempt += 1) {
      const copyInputWithoutDigest = {
        context: generation.frozenContext,
        plan,
        patternVersion: MARKETING_COPY_V2_PROMPT_VERSION,
        ...(resolvedBrief.brandVoice ? { brandVoice: resolvedBrief.brandVoice } : {}),
        ...(effectiveCreativeBrief ? { creativeBrief: effectiveCreativeBrief } : {}),
        ...(resolvedBrief.requiredCta ? { preferredCta: resolvedBrief.requiredCta } : {}),
        ...(adaptiveSnapshot ? { adaptiveSnapshot } : {}),
        ...(previousCopy ? { rewriteIntent: rewriteIntent ?? 'REGENERATE', previousCopy } : {}),
        ...(instruction ? { instruction } : {}),
        ...(validationFeedback ? { validationFeedback } : {}),
      };
      const promptDigest = canonicalDigest({
        ...copyInputWithoutDigest,
        promptSha256: MARKETING_COPY_V2_PROMPT_SHA256,
        validatorVersion: MARKETING_COPY_GROUNDING_VALIDATOR_VERSION,
      });
      const copyResult = await this.ai.writeMarketingContent(
        {
          ...copyInputWithoutDigest,
          inputDigest: promptDigest,
        },
        {
          jobId,
          ownerScope,
          bypassCache: bypassCache || attempt > 0,
        },
      );
      const normalizedFields = normalizeMarketingCopyFields(copyResult.fields);
      const groundingInput = {
        fields: normalizedFields,
        factIds: copyResult.factIds,
        approvedFacts: generation.frozenContext.approvedFacts,
        approvedProfile: generation.frozenContext.profile.facts,
        ...(effectiveCreativeBrief ? { creativeBrief: effectiveCreativeBrief } : {}),
        rewriteIntent: previousCopy ? (rewriteIntent ?? 'REGENERATE') : null,
        mode: 'MODEL' as const,
        enforceWordCount: true,
      };
      const validation = validateMarketingCopyGrounding(groundingInput);
      if (validation.ok) {
        return {
          fields: normalizedFields,
          factIds: copyResult.factIds,
          promptDigest,
          provenance: copyResult.provenance,
        };
      }

      const formattedViolations = validation.issues.map((item) => {
        const codeTag = item.code ? `[${item.code}] ` : '';
        const sourceTag = item.sourceField ? ` (source: ${item.sourceField})` : '';
        return `${codeTag}${item.path}: ${item.reason}${sourceTag}`;
      });

      this.logger?.warn('design_marketing_copy_grounding_rejected', {
        jobId,
        generationId: generation.id,
        attempt: attempt + 1,
        maxAttempts: MAX_COPY_GROUNDING_REPAIR_ATTEMPTS + 1,
        issueCount: validation.issues.length,
        issues: formattedViolations,
      });

      if (attempt < MAX_COPY_GROUNDING_REPAIR_ATTEMPTS) {
        validationFeedback = formattedViolations;
        continue;
      }

      assertMarketingCopyGrounded(groundingInput);
    }

    throw new DesignDomainError(
      'DESIGN_FACT_NOT_PERMITTED',
      'Copy contains unsupported claims, ungrounded metrics or disallowed fact references.',
      false,
    );
  }

  private async executeContentRegen(job: StoredJobRecord, leaseToken: string): Promise<void> {
    if (!job.generationId) {
      await this.failJobWithCas(
        job.id,
        leaseToken,
        new DesignDomainError('NOT_FOUND', 'Generation ID missing on CONTENT_REGEN job.', false),
        'Content regeneration failed.',
      );
      return;
    }

    const generationId = job.generationId;

    try {
      const campaign = await this.store.findCampaignById(job.campaignId);
      const generation = campaign
        ? await this.store.findGenerationById(campaign.id, generationId)
        : undefined;
      if (!campaign || !generation) {
        throw new DesignDomainError('NOT_FOUND', 'Campaign or generation not found.', false);
      }
      const adaptiveSnapshot = readAdaptiveExecutionSnapshot(generation.plan);
      const isAdaptive = adaptiveSnapshot !== null;
      if (!isAdaptive && (!generation.settings.includeContent || generation.contentStatus === 'DISABLED')) {
        throw new DesignDomainError(
          'DESIGN_ARTIFACT_NOT_ELIGIBLE',
          'Marketing content is disabled for this generation.',
          false,
        );
      }
      if (!generation.plan || !generation.planDigest) {
        throw new DesignDomainError(
          'DESIGN_ARTIFACT_NOT_ELIGIBLE',
          'Generation plan is missing.',
          false,
        );
      }

      const writingActive = await this.setStageAndContentStatus(
        job.id,
        leaseToken,
        generationId,
        'WRITING',
        'RUNNING',
        generation.initialOutcome,
      );
      if (!writingActive) return;

      const latestBefore = await this.store.findLatestContentVersion(generationId);
      const decoded = decodeContentRegenRequestId(job.requestId);
      const previousCopy = latestBefore ? latestBefore.fields : null;
      const generatedCopy = await this.generateGroundedMarketingCopy({
        jobId: job.id,
        ownerScope: campaign.projectId,
        generation,
        plan: generation.plan,
        adaptiveSnapshot,
        rewriteIntent: previousCopy ? decoded.intent : undefined,
        instruction: decoded.instruction,
        previousCopy,
        bypassCache: true,
      });
      const persistedProvenance = {
        ...generatedCopy.provenance,
        ...(previousCopy ? { rewriteIntent: decoded.intent } : {}),
        ...(decoded.instruction ? { rewriteInstruction: decoded.instruction } : {}),
      } as DesignInvocationEvidence;
      this.copyEvidenceByGeneration.set(generationId, persistedProvenance);

      await this.store.transaction(async (tx) => {
        const lockedJob = await tx.lockJob(job.id);
        if (!lockedJob) return;
        const now = this.now();
        if (lockedJob.state === 'CANCEL_PENDING') {
          await this.settleCancelledInTx(tx, lockedJob, now);
          return;
        }
        if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== leaseToken) {
          return;
        }

        const lockedGeneration = await tx.lockGeneration(generationId);
        if (!lockedGeneration) return;
        const nextVersion = await tx.nextContentVersionNo(generationId);
        const contentId = randomUUID();
        await tx.insertContentVersion({
          id: contentId,
          generationId,
          version: nextVersion,
          source: 'MODEL',
          locale: lockedGeneration.settings.locale,
          platform: lockedGeneration.settings.platform,
          objective: lockedGeneration.settings.objective,
          fields: generatedCopy.fields,
          factIds: generatedCopy.factIds,
          promptDigest: generatedCopy.promptDigest,
          invocationEvidence: persistedProvenance,
          createdBy: null,
          createdAt: now,
        });
        await tx.updateGenerationOutcome({
          generationId,
          initialOutcome: lockedGeneration.initialOutcome,
          contentStatus: 'READY',
          updatedAt: now,
        });
        await tx.transitionJobState({
          jobId: lockedJob.id,
          expectedRevision: lockedJob.revision,
          state: 'SUCCEEDED',
          stage: null,
          leaseToken: null,
          leaseExpiresAt: null,
          resultVersionId: contentId,
          errorCode: null,
          errorMessage: null,
          errorRetryable: null,
          completedAt: now,
          updatedAt: now,
        });
      });
    } catch (error) {
      try {
        await this.failJobWithCas(job.id, leaseToken, error, 'Content regeneration failed.');
      } catch (persistError) {
        this.logger?.warn('design_content_regen_fail_cas_error', {
          jobId: job.id,
          generationId,
          errorMessage: persistError instanceof Error ? persistError.message : 'Unknown persistence error',
        });
      }
    }
  }

  private async executeCampaign(job: StoredJobRecord, leaseToken: string): Promise<void> {
    if (!job.generationId) {
      await this.failJobWithCas(
        job.id,
        leaseToken,
        new DesignDomainError('NOT_FOUND', 'Generation ID missing on campaign job.', false),
        'Campaign generation failed.',
      );
      return;
    }

    const generationId = job.generationId;

    try {
      const campaign = await this.store.findCampaignById(job.campaignId);
      let generation = campaign
        ? await this.store.findGenerationById(campaign.id, generationId)
        : undefined;
      if (!campaign || !generation) {
        throw new DesignDomainError('NOT_FOUND', 'Campaign or generation not found.', false);
      }

      const slots = await this.store.listSlotsByGeneration(generationId);
      const pinnedRefs = await this.store.listPinnedReferences('GENERATION', generationId);
      if (pinnedRefs.length === 0) {
        throw new DesignDomainError('DESIGN_REFERENCE_REQUIRED', 'Pinned generation references missing.', false);
      }

      // Stage 1: Planning checkpoint
      if (generation.plan === null) {
        if (!(await this.checkActiveOrCancel(job.id, leaseToken))) return;

        const visualProfile = await this.store.findVisualProfileById(generation.frozenContext.visualProfileId);
        const analysis = visualProfile
          ? await this.store.findAnalysisById(campaign.id, visualProfile.analysisId)
          : undefined;
        const coverageSet = new Set<ReferenceClassification>();
        if (analysis) {
          for (const ref of analysis.privateReferences) {
            if (ref.quality === 'UNUSABLE' || ref.identityMatch === 'MISMATCH') continue;
            for (const role of ref.roles) coverageSet.add(role);
          }
        }
        const referenceCoverage: readonly ReferenceClassification[] =
          coverageSet.size > 0 ? [...coverageSet] : ['FRONT'];

        const theme = THEME_SPECS[generation.settings.themeId];
        const plannerInputWithoutDigest = {
          context: generation.frozenContext,
          theme,
          slots: slots.map((slot) => ({
            slotId: slot.id,
            requestedRole: slot.requestedRole,
            effectiveRole: slot.effectiveRole,
          })),
          referenceCoverage,
        };
        const planResult = await this.ai.planCampaign(
          {
            ...plannerInputWithoutDigest,
            inputDigest: canonicalDigest(plannerInputWithoutDigest),
          },
          { jobId: job.id, ownerScope: campaign.projectId, signal: undefined },
        );
        validateCampaignPlan(planResult.plan, generationId, slots);
        this.planningEvidenceByGeneration.set(generationId, planResult.provenance);
        const pDigest = planDigest(planResult.plan);

        const savedPlan = await this.store.transaction(async (tx) => {
          const lockedJob = await tx.lockJob(job.id);
          if (!lockedJob) return false;
          const now = this.now();
          if (lockedJob.state === 'CANCEL_PENDING') {
            await this.settleCancelledInTx(tx, lockedJob, now);
            return false;
          }
          if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== leaseToken) {
            return false;
          }
          await tx.updateGenerationPlan({
            generationId,
            plan: planResult.plan,
            planDigest: pDigest,
            updatedAt: now,
          });
          await tx.transitionJobState({
            jobId: lockedJob.id,
            expectedRevision: lockedJob.revision,
            state: 'RUNNING',
            stage: 'COMPILING',
            updatedAt: now,
          });
          return true;
        });
        if (!savedPlan) return;

        generation = (await this.store.findGenerationById(campaign.id, generationId)) ?? generation;
      }

      const plan = generation.plan;
      const resolvedPlanDigest = generation.planDigest;
      if (!plan || !resolvedPlanDigest) {
        throw new DesignDomainError('DESIGN_CAPABILITY_INVALID_OUTPUT', 'Generation plan missing.', false);
      }

      // Stage 2: Image branch for unsettled slots (including RUNNING/VERIFYING slots with a resumable worker attempt)
      const unsettledSlots = slots.filter(
        (slot) =>
          slot.jobState === 'QUEUED'
          || slot.jobState === 'FAILED_RETRYABLE'
          || slot.jobState === 'RUNNING'
          || slot.jobState === 'VERIFYING',
      );
      if (unsettledSlots.length > 0) {
        const [health, capabilities] = await Promise.all([
          this.worker.getHealth(),
          this.worker.getCapabilities(),
        ]);
        if (!health.ready || !capabilities.ready || capabilities.profiles.length === 0) {
          throw new DesignDomainError('DESIGN_WORKER_UNAVAILABLE', 'Image worker is not ready.', true);
        }
        const profile = this.pickWorkerProfile(capabilities.profiles);
        const refBytesByMediaId = new Map<string, Uint8Array>();
        for (const ref of pinnedRefs) {
          const bytes = await this.media.readAndVerifyPrivateBlob({
            storageKey: ref.storageKey,
            mimeType: ref.mimeType,
            expectedSha256: ref.derivativeSha256,
          });
          refBytesByMediaId.set(ref.mediaId, bytes);
        }

        const primaryRef = pinnedRefs.find((ref) => ref.isPrimary) ?? pinnedRefs[0]!;
        const orderedRefs = [
          primaryRef,
          ...pinnedRefs.filter((ref) => ref.mediaId !== primaryRef.mediaId),
        ].slice(0, Math.min(2, profile.maxReferences));
        const adaptiveSnapshot = readAdaptiveExecutionSnapshot(plan);
        const pinnedRefsByMediaId = new Map(pinnedRefs.map((ref) => [ref.mediaId, ref]));

        for (const slot of unsettledSlots) {
          const adaptiveImage = adaptiveSnapshot?.images.find((img) => img.slotId === slot.id) ?? null;
          await this.processCampaignSlot({
            jobId: job.id,
            leaseToken,
            campaign,
            generation,
            plan,
            planDigest: resolvedPlanDigest,
            slot,
            profile,
            workerEpoch: capabilities.workerEpoch,
            workerRuntimeRevision: profile.runtimeRevision,
            orderedRefs,
            pinnedRefsByMediaId,
            refBytesByMediaId,
            adaptiveSnapshot,
            adaptiveImage,
          });
        }
      }

      // Stage 3: Independent Vietnamese copy branch
      const currentGen = await this.store.findGenerationById(campaign.id, generationId);
      if (!currentGen) return;

      if (
        currentGen.settings.includeContent
        && (currentGen.contentStatus === 'QUEUED' || currentGen.contentStatus === 'FAILED_RETRYABLE')
      ) {
        const writingActive = await this.setStageAndContentStatus(
          job.id,
          leaseToken,
          generationId,
          'WRITING',
          'RUNNING',
          currentGen.initialOutcome,
        );
        if (!writingActive) return;

        try {
          const adaptiveSnapshot = readAdaptiveExecutionSnapshot(plan);
          const generatedCopy = await this.generateGroundedMarketingCopy({
            jobId: job.id,
            ownerScope: campaign.projectId,
            generation: currentGen,
            plan,
            adaptiveSnapshot,
            bypassCache: false,
          });
          this.copyEvidenceByGeneration.set(generationId, generatedCopy.provenance);

          const publishedCopy = await this.store.transaction(async (tx) => {
            const lockedJob = await tx.lockJob(job.id);
            if (!lockedJob) return false;
            const now = this.now();
            if (lockedJob.state === 'CANCEL_PENDING') {
              await this.settleCancelledInTx(tx, lockedJob, now);
              return false;
            }
            if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== leaseToken) {
              return false;
            }
            const lockedGen = await tx.lockGeneration(generationId);
            const nextVersion = await tx.nextContentVersionNo(generationId);
            await tx.insertContentVersion({
              id: randomUUID(),
              generationId,
              version: nextVersion,
              source: 'MODEL',
              locale: currentGen.settings.locale,
              platform: currentGen.settings.platform,
              objective: currentGen.settings.objective,
              fields: generatedCopy.fields,
              factIds: generatedCopy.factIds,
              promptDigest: generatedCopy.promptDigest,
              invocationEvidence: generatedCopy.provenance,
              createdBy: null,
              createdAt: now,
            });
            await tx.updateGenerationOutcome({
              generationId,
              initialOutcome: lockedGen?.initialOutcome ?? currentGen.initialOutcome,
              contentStatus: 'READY',
              updatedAt: now,
            });
            return true;
          });
          if (!publishedCopy) return;
        } catch {
          const failedCopy = await this.store.transaction(async (tx) => {
            const lockedJob = await tx.lockJob(job.id);
            if (!lockedJob) return false;
            const now = this.now();
            if (lockedJob.state === 'CANCEL_PENDING') {
              await this.settleCancelledInTx(tx, lockedJob, now);
              return false;
            }
            if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== leaseToken) {
              return false;
            }
            const lockedGen = await tx.lockGeneration(generationId);
            await tx.updateGenerationOutcome({
              generationId,
              initialOutcome: lockedGen?.initialOutcome ?? currentGen.initialOutcome,
              contentStatus: 'FAILED_FINAL',
              updatedAt: now,
            });
            return true;
          });
          if (!failedCopy) return;
        }
      }

      // Stage 4: Settle parent campaign job
      await this.store.transaction(async (tx) => {
        const lockedJob = await tx.lockJob(job.id);
        if (!lockedJob) return;
        const now = this.now();

        if (lockedJob.state === 'CANCEL_PENDING') {
          await this.settleCancelledInTx(tx, lockedJob, now);
          return;
        }
        if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== leaseToken) {
          return;
        }

        const latestGeneration = await tx.lockGeneration(generationId);
        const latestSlots = await tx.listSlotsByGeneration(generationId);
        if (!latestGeneration) return;

        const retryableSlots = latestSlots.filter((slot) => slot.jobState === 'FAILED_RETRYABLE');
        if (retryableSlots.length > 0 && lockedJob.attempt < lockedJob.maxAttempts) {
          await tx.transitionJobState({
            jobId: lockedJob.id,
            expectedRevision: lockedJob.revision,
            state: 'FAILED_RETRYABLE',
            stage: null,
            leaseToken: null,
            leaseExpiresAt: null,
            errorCode: 'DESIGN_WORKER_UNAVAILABLE',
            errorMessage: 'One or more asset slots failed transiently and can be retried.',
            errorRetryable: true,
            completedAt: null,
            updatedAt: now,
          });
          return;
        }

        const finalizedSlots: { readonly jobState: DesignSlotState }[] = [];
        for (const slot of latestSlots) {
          if (slot.jobState === 'FAILED_RETRYABLE') {
            await tx.updateSlotState({
              slotId: slot.id,
              expectedRevision: slot.revision,
              jobState: 'FAILED_FINAL',
              updatedAt: now,
            });
            finalizedSlots.push({ jobState: 'FAILED_FINAL' });
          } else {
            finalizedSlots.push({ jobState: slot.jobState });
          }
        }

        const outcome =
          aggregateCampaignOutcome({
            slots: finalizedSlots,
            contentStatus: latestGeneration.contentStatus,
          }) ?? 'FAILED';

        await tx.updateGenerationOutcome({
          generationId,
          initialOutcome: outcome,
          contentStatus: latestGeneration.contentStatus,
          updatedAt: now,
        });

        const hasDeliverableOrReview =
          finalizedSlots.some(
            (slot) => slot.jobState === 'READY' || slot.jobState === 'REVIEW_REQUIRED',
          ) || latestGeneration.contentStatus === 'READY';

        await tx.transitionJobState({
          jobId: lockedJob.id,
          expectedRevision: lockedJob.revision,
          state: hasDeliverableOrReview ? 'SUCCEEDED' : 'FAILED_FINAL',
          stage: null,
          leaseToken: null,
          leaseExpiresAt: null,
          ...(hasDeliverableOrReview
            ? {
              errorCode: null,
              errorMessage: null,
              errorRetryable: null,
            }
            : {
              errorCode: 'DESIGN_WORKER_UNAVAILABLE',
              errorMessage: 'Campaign generation produced no deliverables.',
              errorRetryable: false,
            }),
          completedAt: now,
          updatedAt: now,
        });
      });
    } catch (error) {
      if (error instanceof FencedJobError) {
        if (error.cancelRequested) {
          await this.finalizeCancelledIfPending(job.id);
        }
        return;
      }
      await this.failJobWithCas(job.id, leaseToken, error, 'Campaign generation failed.');
    }
  }

  private async processCampaignSlot(input: {
    readonly jobId: string;
    readonly leaseToken: string;
    readonly campaign: StoredCampaignRecord;
    readonly generation: StoredGenerationRecord;
    readonly plan: DesignCampaignPlan;
    readonly planDigest: string;
    readonly slot: StoredSlotRecord;
    readonly profile: DesignWorkerProfile;
    readonly workerEpoch: string;
    readonly workerRuntimeRevision: string;
    readonly orderedRefs: readonly StoredPinnedReferenceRecord[];
    readonly pinnedRefsByMediaId: ReadonlyMap<string, StoredPinnedReferenceRecord>;
    readonly refBytesByMediaId: ReadonlyMap<string, Uint8Array>;
    readonly adaptiveSnapshot: AdaptiveExecutionSnapshot | null;
    readonly adaptiveImage: AdaptiveExecutionImageSnapshot | null;
    readonly queuedAttemptId?: string | null;
    readonly targetedRegeneration?: TargetedRegenerationPlan | null;
  }): Promise<void> {
    await this.runWorkerSlotAttempt({
      ...input,
      mode: 'CAMPAIGN',
      seed: input.adaptiveImage ? input.adaptiveImage.generationSettings.seed : 100 + input.slot.ordinal,
    });
  }

  private async runWorkerSlotAttempt(input: {
    readonly mode: 'CAMPAIGN' | 'ASSET_REGEN';
    readonly jobId: string;
    readonly leaseToken: string;
    readonly campaign: StoredCampaignRecord;
    readonly generation: StoredGenerationRecord;
    readonly plan: DesignCampaignPlan;
    readonly planDigest: string;
    readonly slot: StoredSlotRecord;
    readonly seed: number;
    readonly profile: DesignWorkerProfile;
    readonly workerEpoch: string;
    readonly workerRuntimeRevision: string;
    readonly orderedRefs: readonly StoredPinnedReferenceRecord[];
    readonly pinnedRefsByMediaId: ReadonlyMap<string, StoredPinnedReferenceRecord>;
    readonly refBytesByMediaId: ReadonlyMap<string, Uint8Array>;
    readonly adaptiveSnapshot: AdaptiveExecutionSnapshot | null;
    readonly adaptiveImage: AdaptiveExecutionImageSnapshot | null;
    readonly queuedAttemptId?: string | null;
    readonly targetedRegeneration?: TargetedRegenerationPlan | null;
  }): Promise<void> {
    let currentSlotRevision = input.slot.revision;
    const cancelSlotState: DesignSlotState =
      input.mode === 'ASSET_REGEN' && input.slot.currentVersionId ? 'READY' : 'CANCELLED';

    // Check whether an existing in-flight worker attempt (SUBMITTING / RUNNING) for this job+slot,
    // or a reconciled attempt referenced via queuedAttempt.provenance.reconcileAttemptId,
    // can be resumed without issuing a duplicate worker submission.
    const existingSlotAttempts = await this.store.listAttemptsBySlot(input.slot.id);
    const queuedCarrierAttempt = input.queuedAttemptId
      ? existingSlotAttempts.find((a) => a.id === input.queuedAttemptId) ?? null
      : null;
    const reconcileAttemptId =
      typeof queuedCarrierAttempt?.provenance?.reconcileAttemptId === 'string'
        ? queuedCarrierAttempt.provenance.reconcileAttemptId
        : null;
    const resumableAttempt =
      (reconcileAttemptId
        ? existingSlotAttempts.find(
            (a) =>
              a.id === reconcileAttemptId
              && (a.state === 'RUNNING' || a.state === 'SUBMITTING' || a.state === 'OUTCOME_UNKNOWN'),
          )
        : undefined)
      ?? [...existingSlotAttempts]
        .reverse()
        .find((a) => a.jobId === input.jobId && (a.state === 'SUBMITTING' || a.state === 'RUNNING'));

    let attemptId: string;
    let spec: ImageGenerationSpec;
    let reqDigest: string;
    let workerRequest: DesignWorkerRequest | undefined;
    let resumeExistingAttempt = false;

    if (resumableAttempt) {
      attemptId = resumableAttempt.id;
      if (
        resumableAttempt.workerEpoch !== input.workerEpoch
        || !resumableAttempt.compiledSpec
        || !resumableAttempt.requestDigest
      ) {
        await this.recordSlotFailure(
          input.mode,
          input.jobId,
          input.leaseToken,
          input.slot.id,
          currentSlotRevision,
          attemptId,
          new DesignDomainError(
            'DESIGN_WORKER_OUTCOME_UNKNOWN',
            'Worker epoch or attempt state changed before resumable attempt could be reconciled.',
            false,
          ),
        );
        return;
      }
      spec = resumableAttempt.compiledSpec;
      reqDigest = resumableAttempt.requestDigest;
      resumeExistingAttempt = true;

      const resumeAuthorized = await this.store.transaction(async (tx) => {
        const lockedJob = await tx.lockJob(input.jobId);
        if (!lockedJob) return 'fenced' as const;
        const now = this.now();
        if (lockedJob.state === 'CANCEL_PENDING') {
          await tx.updateAttemptState({ attemptId, state: 'CANCELLED', updatedAt: now });
          await tx.updateSlotState({
            slotId: input.slot.id,
            expectedRevision: currentSlotRevision,
            jobState: cancelSlotState,
            updatedAt: now,
          });
          await this.settleCancelledInTx(tx, lockedJob, now);
          return 'cancelled' as const;
        }
        if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== input.leaseToken) {
          return 'fenced' as const;
        }
        await tx.updateAttemptState({
          attemptId,
          state: resumableAttempt.state === 'OUTCOME_UNKNOWN' ? 'RUNNING' : resumableAttempt.state,
          leaseToken: input.leaseToken,
          leaseExpiresAt: lockedJob.leaseExpiresAt,
          updatedAt: now,
        });
        if (queuedCarrierAttempt && queuedCarrierAttempt.id !== attemptId && queuedCarrierAttempt.state === 'QUEUED') {
          await tx.updateAttemptState({
            attemptId: queuedCarrierAttempt.id,
            state: 'CANCELLED',
            updatedAt: now,
          });
        }
        await tx.transitionJobState({
          jobId: lockedJob.id,
          expectedRevision: lockedJob.revision,
          state: 'RUNNING',
          stage: 'GENERATING',
          updatedAt: now,
        });
        return 'ok' as const;
      });
      if (resumeAuthorized !== 'ok') {
        throw new FencedJobError(resumeAuthorized === 'cancelled');
      }
    } else {
      const startOk = await this.store.transaction(async (tx) => {
        const lockedJob = await tx.lockJob(input.jobId);
        if (!lockedJob) return 'fenced' as const;
        const now = this.now();
        if (lockedJob.state === 'CANCEL_PENDING') {
          await this.settleCancelledInTx(tx, lockedJob, now);
          return 'cancelled' as const;
        }
        if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== input.leaseToken) {
          return 'fenced' as const;
        }
        await tx.transitionJobState({
          jobId: lockedJob.id,
          expectedRevision: lockedJob.revision,
          state: 'RUNNING',
          stage: 'COMPILING',
          updatedAt: now,
        });
        return 'ok' as const;
      });

      if (startOk !== 'ok') {
        throw new FencedJobError(startOk === 'cancelled');
      }

      const resolvedInferenceDefaults =
        this.inferenceDefaultsOverride
        ?? PROFILE_INFERENCE_DEFAULTS[input.profile.id]
        ?? FALLBACK_INFERENCE_DEFAULTS;

      let bindings: DesignReferenceBinding[];
      let effectiveOrderedRefs: readonly StoredPinnedReferenceRecord[];

      if (input.adaptiveSnapshot) {
        if (!input.adaptiveImage) {
          throw new DesignDomainError(
            'DESIGN_INTEGRITY_FAILED',
            `Adaptive execution snapshot is missing slot "${input.slot.id}".`,
            false,
          );
        }
        // S3-P01 / S3-P03C: Consume exact persisted compiledPrompt (or targeted regeneration refined prompt)
        // and exact ordered referenceBindings directly — ZERO Planner / VLM calls!
        const effectiveSnapshot = input.targetedRegeneration
          ? {
              ...input.adaptiveSnapshot,
              compilerVersion: input.targetedRegeneration.compilerVersion,
            }
          : input.adaptiveSnapshot;
        const effectiveImage = input.targetedRegeneration
          ? {
              ...input.adaptiveImage,
              compiledPrompt: input.targetedRegeneration.compiledPrompt,
              compiledPromptHash: input.targetedRegeneration.compiledPromptHash,
              compiledPromptBytes: input.targetedRegeneration.compiledPromptBytes,
            }
          : input.adaptiveImage;

        const built = buildAdaptiveImageSpecFromSnapshot({
          generationId: input.generation.id,
          snapshot: effectiveSnapshot,
          imageSnap: effectiveImage,
          slot: input.slot,
          pinnedRefsByMediaId: input.pinnedRefsByMediaId,
          workerProfile: input.profile,
          seed: input.seed,
          inferenceDefaults: resolvedInferenceDefaults,
        });
        spec = built.spec;
        bindings = [...spec.bindings];
        effectiveOrderedRefs = built.orderedPinnedRefs.map((ref) => {
          const full = input.pinnedRefsByMediaId.get(ref.mediaId);
          if (!full) {
            throw new DesignDomainError(
              'DESIGN_REFERENCE_REQUIRED',
              `Pinned product reference "${ref.mediaId}" is unavailable.`,
              false,
            );
          }
          return full;
        });
      } else {
        bindings = input.orderedRefs.map((ref, idx) => ({
          slot: idx + 1,
          mediaId: ref.mediaId,
          derivativeAssetId: ref.assetId,
          sha256: ref.derivativeSha256,
          role: idx === 0 ? 'FRONT' : 'ALTERNATE',
        }));
        effectiveOrderedRefs = input.orderedRefs;

        const size = input.profile.sizes.find((s) => s.width === 1024 && s.height === 1024)
          ?? input.profile.sizes[0]!;
        const inference = {
          width: size.width,
          height: size.height,
          seed: input.seed,
          steps: resolvedInferenceDefaults.steps,
          sampler: resolvedInferenceDefaults.sampler,
          scheduler: resolvedInferenceDefaults.scheduler,
          guidance: resolvedInferenceDefaults.guidance,
        };

        const compilerInputBase = {
          context: input.generation.frozenContext,
          plan: input.plan,
          slotId: input.slot.id,
          bindings,
          limits: {
            maxPromptBytes: input.profile.maxPromptBytes,
            maxPromptTokens: input.profile.maxPromptBytes,
            constraintsVersion: CONSTRAINTS_VERSION,
          },
          modelProfileId: input.profile.id,
          inference,
          workflowDigest: input.profile.workflowDigest,
          modelDigest: input.profile.modelDigest,
        };
        spec = await this.ai.compileImagePrompt(
          {
            ...compilerInputBase,
            inputDigest: canonicalDigest(compilerInputBase),
          },
          { ownerScope: input.campaign.projectId, signal: undefined },
        );
      }
      validateCompiledSpec(spec, input.generation.id, input.slot, input.profile.maxPromptBytes);

      attemptId = input.queuedAttemptId ?? randomUUID();

      const stagingOk = await this.store.transaction(async (tx) => {
        const lockedJob = await tx.lockJob(input.jobId);
        if (!lockedJob) return 'fenced' as const;
        const now = this.now();
        if (lockedJob.state === 'CANCEL_PENDING') {
          await this.settleCancelledInTx(tx, lockedJob, now);
          return 'cancelled' as const;
        }
        if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== input.leaseToken) {
          return 'fenced' as const;
        }

        if (input.queuedAttemptId) {
          await tx.updateAttemptState({
            attemptId,
            state: 'STAGING',
            specDigest: spec.specDigest,
            compiledSpec: spec,
            workerEpoch: input.workerEpoch,
            leaseToken: input.leaseToken,
            leaseExpiresAt: lockedJob.leaseExpiresAt,
            updatedAt: now,
          });
        } else {
          const existingAttempts = await tx.listAttemptsBySlot(input.slot.id);
          const attemptNo = existingAttempts.length + 1;
          await tx.insertAttempt({
            id: attemptId,
            slotId: input.slot.id,
            jobId: input.jobId,
            attemptNo,
            state: 'STAGING',
            specDigest: spec.specDigest,
            requestDigest: null,
            compiledSpec: spec,
            workerEpoch: input.workerEpoch,
            workerRemoteId: null,
            stagedRefs: null,
            receiptExpiresAt: null,
            downloadExpiresAt: null,
            leaseToken: input.leaseToken,
            leaseExpiresAt: lockedJob.leaseExpiresAt,
            provenance: null,
            errorCode: null,
            errorRetryable: null,
            createdAt: now,
            updatedAt: now,
          });
        }

        await tx.updateSlotState({
          slotId: input.slot.id,
          expectedRevision: currentSlotRevision,
          jobState: 'RUNNING',
          updatedAt: now,
        });
        currentSlotRevision += 1;

        await tx.transitionJobState({
          jobId: lockedJob.id,
          expectedRevision: lockedJob.revision,
          state: 'RUNNING',
          stage: 'GENERATING',
          updatedAt: now,
        });
        return 'ok' as const;
      });

      if (stagingOk !== 'ok') {
        throw new FencedJobError(stagingOk === 'cancelled');
      }

      const stagedRefs: {
        readonly slot: 1 | 2;
        readonly stageId: string;
        readonly sha256: string;
        readonly sizeBytes: number;
        readonly mime: 'image/jpeg' | 'image/png' | 'image/webp';
      }[] = [];

      try {
        for (const binding of bindings) {
          const bytes = input.refBytesByMediaId.get(binding.mediaId);
          const ref = effectiveOrderedRefs.find((r) => r.mediaId === binding.mediaId);
          if (!bytes || !ref) {
            throw new DesignDomainError('DESIGN_INTEGRITY_FAILED', 'Reference bytes missing.', false);
          }
          const slotIndex = binding.slot === 2 ? 2 : 1;
          const stageReceipt = await this.worker.stageReference({
            attemptId,
            slot: slotIndex,
            workerEpoch: input.workerEpoch,
            sha256: binding.sha256,
            mime: ref.mimeType,
            bytes,
          });
          stagedRefs.push({
            slot: slotIndex,
            stageId: stageReceipt.staged.stageId,
            sha256: stageReceipt.staged.sha256,
            sizeBytes: stageReceipt.staged.sizeBytes,
            mime: stageReceipt.staged.mime,
          });
        }
      } catch (error) {
        await this.recordSlotFailure(
          input.mode,
          input.jobId,
          input.leaseToken,
          input.slot.id,
          currentSlotRevision,
          attemptId,
          error,
        );
        return;
      }

      const deadlineAt = new Date(this.now().getTime() + WORKER_DEADLINE_MS).toISOString();
      const requestWithoutDigest: Omit<DesignWorkerRequest, 'requestDigest'> = {
        protocol: 'design-worker.v1',
        attemptId,
        generationId: input.generation.id,
        slotId: input.slot.id,
        effectiveRole: input.slot.effectiveRole,
        specDigest: spec.specDigest,
        expectedWorkerEpoch: input.workerEpoch,
        profileId: input.profile.id,
        workflowDigest: input.profile.workflowDigest,
        modelDigest: input.profile.modelDigest,
        prompt: spec.prompt.text,
        inference: spec.inference,
        references: stagedRefs,
        deadlineAt,
      };
      reqDigest = workerRequestDigest(requestWithoutDigest);
      workerRequest = {
        ...requestWithoutDigest,
        requestDigest: reqDigest,
      };

      const submitAuthorized = await this.store.transaction(async (tx) => {
        const lockedJob = await tx.lockJob(input.jobId);
        if (!lockedJob) return 'fenced' as const;
        const now = this.now();
        if (lockedJob.state === 'CANCEL_PENDING') {
          await tx.updateAttemptState({
            attemptId,
            state: 'CANCELLED',
            updatedAt: now,
          });
          await tx.updateSlotState({
            slotId: input.slot.id,
            expectedRevision: currentSlotRevision,
            jobState: cancelSlotState,
            updatedAt: now,
          });
          await this.settleCancelledInTx(tx, lockedJob, now);
          return 'cancelled' as const;
        }
        if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== input.leaseToken) {
          return 'fenced' as const;
        }
        await tx.updateAttemptState({
          attemptId,
          state: 'SUBMITTING',
          requestDigest: reqDigest,
          stagedRefs,
          updatedAt: now,
        });
        return 'ok' as const;
      });

      if (submitAuthorized !== 'ok') {
        throw new FencedJobError(submitAuthorized === 'cancelled');
      }
    }

    try {
      let receipt: DesignWorkerReceipt;
      let initialStatus: DesignWorkerStatus | undefined;

      if (resumeExistingAttempt) {
        let reconciledStatus: DesignWorkerStatus;
        try {
          reconciledStatus = await this.worker.readJob({
            attemptId,
            workerEpoch: input.workerEpoch,
          });
        } catch (reconcileError) {
          if (isUnreconcilableReadError(reconcileError)) {
            throw new DesignDomainError(
              'DESIGN_WORKER_OUTCOME_UNKNOWN',
              'Worker receipt or epoch could not be reconciled while resuming attempt.',
              false,
            );
          }
          throw reconcileError;
        }
        receipt = reconciledStatus.receipt;
        initialStatus = reconciledStatus;
      } else {
        try {
          receipt = await this.worker.submitJob({
            workerEpoch: input.workerEpoch,
            request: workerRequest!,
          });
        } catch (submitError) {
          if (!isAmbiguousSubmitError(submitError)) {
            throw submitError;
          }

          let reconciledStatus: DesignWorkerStatus;
          try {
            reconciledStatus = await this.worker.readJob({
              attemptId,
              workerEpoch: input.workerEpoch,
            });
          } catch (reconcileError) {
            if (isUnreconcilableReadError(reconcileError)) {
              throw new DesignDomainError(
                'DESIGN_WORKER_OUTCOME_UNKNOWN',
                'Worker receipt or epoch could not be reconciled after ambiguous submit.',
                false,
              );
            }
            throw reconcileError;
          }

          if (
            !receiptMatchesAttempt(reconciledStatus.receipt, {
              attemptId,
              workerEpoch: input.workerEpoch,
              requestDigest: reqDigest,
              specDigest: spec.specDigest,
            })
          ) {
            throw new DesignDomainError(
              'DESIGN_WORKER_OUTCOME_UNKNOWN',
              'Worker receipt or epoch could not be reconciled after ambiguous submit.',
              false,
            );
          }

          receipt = reconciledStatus.receipt;
          initialStatus = reconciledStatus;
        }
      }

      if (
        !receiptMatchesAttempt(receipt, {
          attemptId,
          workerEpoch: input.workerEpoch,
          requestDigest: reqDigest,
          specDigest: spec.specDigest,
        })
      ) {
        throw new DesignDomainError(
          'DESIGN_WORKER_OUTCOME_UNKNOWN',
          'Worker receipt digest or epoch mismatch.',
          false,
        );
      }

      await this.store.transaction(async (tx) => {
        const lockedJob = await tx.lockJob(input.jobId);
        if (!lockedJob || lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== input.leaseToken) {
          return;
        }
        await tx.updateAttemptState({
          attemptId,
          state: 'RUNNING',
          workerRemoteId: receipt.remoteId,
          receiptExpiresAt: new Date(receipt.receiptExpiresAt),
          updatedAt: this.now(),
        });
      });

      let status: DesignWorkerStatus | undefined = initialStatus;
      for (let pollAttempt = 0; pollAttempt < this.workerMaxPollAttempts; pollAttempt += 1) {
        const jobMidPoll = await this.store.findJobById(input.jobId);
        if (!jobMidPoll) throw new FencedJobError(false);
        if (jobMidPoll.state === 'CANCEL_PENDING') {
          if (
            (!status || status.state === 'QUEUED' || status.state === 'RUNNING')
            && input.profile.cancellation !== 'NONE'
          ) {
            await this.worker.cancelJob({ attemptId, workerEpoch: input.workerEpoch }).catch(() => undefined);
          }
          await this.cancelAttemptAndSlotInTx(
            input.jobId,
            input.slot.id,
            currentSlotRevision,
            attemptId,
            cancelSlotState,
          );
          throw new FencedJobError(true);
        }
        if (jobMidPoll.state !== 'RUNNING' || jobMidPoll.leaseToken !== input.leaseToken) {
          throw new FencedJobError(false);
        }

        const remainingLeaseMs = jobMidPoll.leaseExpiresAt
          ? jobMidPoll.leaseExpiresAt.getTime() - this.now().getTime()
          : 0;
        if (remainingLeaseMs < this.leaseDurationMs / 2) {
          const renewStatus = await this.store.transaction(async (tx) => {
            const lockedJob = await tx.lockJob(input.jobId);
            if (!lockedJob) return 'fenced' as const;
            const now = this.now();
            if (lockedJob.state === 'CANCEL_PENDING') {
              await tx.updateAttemptState({ attemptId, state: 'CANCELLED', updatedAt: now });
              await tx.updateSlotState({
                slotId: input.slot.id,
                expectedRevision: currentSlotRevision,
                jobState: cancelSlotState,
                updatedAt: now,
              });
              await this.settleCancelledInTx(tx, lockedJob, now);
              return 'cancelled' as const;
            }
            if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== input.leaseToken) {
              return 'fenced' as const;
            }
            await tx.transitionJobState({
              jobId: lockedJob.id,
              expectedRevision: lockedJob.revision,
              state: 'RUNNING',
              stage: lockedJob.stage,
              leaseExpiresAt: new Date(now.getTime() + this.leaseDurationMs),
              updatedAt: now,
            });
            return 'ok' as const;
          });
          if (renewStatus !== 'ok') {
            if (renewStatus === 'cancelled' && input.profile.cancellation !== 'NONE') {
              await this.worker.cancelJob({ attemptId, workerEpoch: input.workerEpoch }).catch(() => undefined);
            }
            throw new FencedJobError(renewStatus === 'cancelled');
          }
        }

        if (!status) {
          status = await this.worker.readJob({
            attemptId,
            workerEpoch: input.workerEpoch,
          });
        }
        if (
          !receiptMatchesAttempt(status.receipt, {
            attemptId,
            workerEpoch: input.workerEpoch,
            requestDigest: reqDigest,
            specDigest: spec.specDigest,
          })
        ) {
          throw new DesignDomainError(
            'DESIGN_WORKER_OUTCOME_UNKNOWN',
            'Worker status receipt digest or epoch mismatch.',
            false,
          );
        }

        if (status.state !== 'QUEUED' && status.state !== 'RUNNING') {
          break;
        }

        if (pollAttempt + 1 < this.workerMaxPollAttempts) {
          status = undefined;
          await this.sleep(this.workerPollIntervalMs);
        }
      }

      if (!status) {
        throw new DesignDomainError('DESIGN_WORKER_UNAVAILABLE', 'Worker status missing after polling.', true);
      }

      const jobAfterRead = await this.store.findJobById(input.jobId);
      if (!jobAfterRead) throw new FencedJobError(false);
      if (jobAfterRead.state === 'CANCEL_PENDING') {
        if (
          (status.state === 'QUEUED' || status.state === 'RUNNING')
          && input.profile.cancellation !== 'NONE'
        ) {
          await this.worker.cancelJob({ attemptId, workerEpoch: input.workerEpoch }).catch(() => undefined);
        }
        await this.cancelAttemptAndSlotInTx(
          input.jobId,
          input.slot.id,
          currentSlotRevision,
          attemptId,
          cancelSlotState,
        );
        throw new FencedJobError(true);
      }
      if (jobAfterRead.state !== 'RUNNING' || jobAfterRead.leaseToken !== input.leaseToken) {
        throw new FencedJobError(false);
      }

      if (status.state === 'FAILED') {
        await this.recordSlotFailure(
          input.mode,
          input.jobId,
          input.leaseToken,
          input.slot.id,
          currentSlotRevision,
          attemptId,
          status.error,
        );
        return;
      }
      if (status.state !== 'SUCCEEDED') {
        const stillInFlight = status.state === 'QUEUED' || status.state === 'RUNNING';
        await this.recordSlotFailure(
          input.mode,
          input.jobId,
          input.leaseToken,
          input.slot.id,
          currentSlotRevision,
          attemptId,
          stillInFlight
            ? new DesignDomainError(
                'DESIGN_WORKER_OUTCOME_UNKNOWN',
                'Worker did not reach terminal state before polling timeout; reconciliation required.',
                false,
              )
            : new DesignDomainError('DESIGN_WORKER_UNAVAILABLE', 'Worker did not reach terminal state.', true),
        );
        return;
      }

      const verifyingOk = await this.store.transaction(async (tx) => {
        const lockedJob = await tx.lockJob(input.jobId);
        if (!lockedJob) return 'fenced' as const;
        const now = this.now();
        if (lockedJob.state === 'CANCEL_PENDING') {
          await tx.updateAttemptState({ attemptId, state: 'CANCELLED', updatedAt: now });
          await tx.updateSlotState({
            slotId: input.slot.id,
            expectedRevision: currentSlotRevision,
            jobState: cancelSlotState,
            updatedAt: now,
          });
          await this.settleCancelledInTx(tx, lockedJob, now);
          return 'cancelled' as const;
        }
        if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== input.leaseToken) {
          return 'fenced' as const;
        }
        await tx.updateSlotState({
          slotId: input.slot.id,
          expectedRevision: currentSlotRevision,
          jobState: 'VERIFYING',
          updatedAt: now,
        });
        currentSlotRevision += 1;
        await tx.transitionJobState({
          jobId: lockedJob.id,
          expectedRevision: lockedJob.revision,
          state: 'RUNNING',
          stage: 'VERIFYING',
          updatedAt: now,
        });
        return 'ok' as const;
      });
      if (verifyingOk !== 'ok') {
        throw new FencedJobError(verifyingOk === 'cancelled');
      }

      const transferStart = Date.now();
      const downloadDeadlineMs = new Date(status.output.downloadExpiresAt).getTime();
      let outputBytes: Awaited<ReturnType<DesignWorkerPort['readOutput']>> | undefined;
      for (let retry = 0; ; retry += 1) {
        try {
          outputBytes = await this.worker.readOutput({
            attemptId,
            outputId: status.output.id,
            workerEpoch: input.workerEpoch,
          });
          break;
        } catch (readErr) {
          const beforeExpiry =
            Number.isFinite(downloadDeadlineMs) && this.now().getTime() < downloadDeadlineMs;
          if (
            !isRetryableOutputTransferError(readErr)
            || !beforeExpiry
            || retry >= this.maxOutputDownloadRetries
          ) {
            throw readErr;
          }
          const jobMidTransfer = await this.store.findJobById(input.jobId);
          if (!jobMidTransfer) throw new FencedJobError(false);
          if (jobMidTransfer.state === 'CANCEL_PENDING') {
            await this.cancelAttemptAndSlotInTx(
              input.jobId,
              input.slot.id,
              currentSlotRevision,
              attemptId,
              cancelSlotState,
            );
            throw new FencedJobError(true);
          }
          if (jobMidTransfer.state !== 'RUNNING' || jobMidTransfer.leaseToken !== input.leaseToken) {
            throw new FencedJobError(false);
          }
          await this.sleep(this.workerPollIntervalMs);
        }
      }
      const transferMs = Math.max(0, Date.now() - transferStart);

      const verified = await this.media.verifyGeneratedImage(outputBytes.bytes, {
        width: spec.inference.width,
        height: spec.inference.height,
        maxBytes: input.profile.maxOutputBytes,
        expectedSha256: status.output.sha256,
      });

      const pendingIntent: DurableDesignAssetIntent = await createPendingDesignAssetIntent({
        store: this.store,
        media: this.media,
        projectId: input.campaign.projectId,
        uploadedBy: input.campaign.ownerUserId,
        blobKind: 'IMAGE',
        assetKind: 'design-artifact',
        mimeType: verified.mime,
        sizeBytes: verified.sizeBytes,
        width: verified.width,
        height: verified.height,
        sha256: verified.sha256,
        operationId: attemptId,
        createdAt: this.now(),
      });

      try {
        await this.media.storePrivateBlob({
          projectId: input.campaign.projectId,
          kind: 'IMAGE',
          mime: verified.mime,
          bytes: outputBytes.bytes,
          expectedSha256: verified.sha256,
          storageKey: pendingIntent.storageKey,
        });
      } catch (uploadError) {
        await reconcileAndCleanupPendingAsset({
          store: this.store,
          media: this.media,
          intent: pendingIntent,
          reason: 'artifact_upload_failed',
          logger: this.logger,
        });
        throw uploadError;
      }

      let published: 'published' | 'cancelled' | 'fenced';
      try {
        published = await this.store.transaction(async (tx) => {
          const lockedJob = await tx.lockJob(input.jobId);
          const now = this.now();
          if (!lockedJob || lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== input.leaseToken) {
            if (lockedJob?.state === 'CANCEL_PENDING') {
              await tx.updateAttemptState({ attemptId, state: 'CANCELLED', updatedAt: now });
              await tx.updateSlotState({
                slotId: input.slot.id,
                expectedRevision: currentSlotRevision,
                jobState: cancelSlotState,
                updatedAt: now,
              });
              await this.settleCancelledInTx(tx, lockedJob, now);
              return 'cancelled' as const;
            }
            return 'fenced' as const;
          }

          if (tx.lockAttempt) {
            const lockedAttempt = await tx.lockAttempt(attemptId);
            if (
              !lockedAttempt
              || (lockedAttempt.state !== 'RUNNING' && lockedAttempt.state !== 'SUBMITTING')
            ) {
              return 'fenced' as const;
            }
          }
          if (tx.findAssetVersionByAttemptId) {
            const existingVersion = await tx.findAssetVersionByAttemptId(attemptId);
            if (existingVersion) {
              return 'fenced' as const;
            }
          }

          const nextVersion = await tx.nextAssetVersionNo(input.slot.id);
          const assetId = pendingIntent.assetId;
          const versionId = randomUUID();

          const planningProv =
            this.planningEvidenceByGeneration.get(input.generation.id)
            ?? buildFallbackEvidence(input.generation, 'plan');
          const understandingProv = buildFallbackEvidence(input.generation, 'understand');

          const provenance = {
            schemaVersion: 'design-provenance.v1',
            generationId: input.generation.id,
            slotId: input.slot.id,
            attemptId,
            snapshotDigest: input.generation.snapshotDigest,
            planDigest: input.planDigest,
            plan: input.plan,
            providers: {
              understanding: understandingProv,
              planning: planningProv,
            },
            imageSpec: spec,
            workerRequestDigest: reqDigest,
            workerEpoch: receipt.workerEpoch,
            workerRuntimeRevision: input.workerRuntimeRevision,
            workerRemoteId: receipt.remoteId,
            outputDigest: verified.sha256,
            observedAt: now.toISOString(),
            latency: {
              queueMs: 0,
              inferenceMs: status.output.inferenceMs,
              transferMs,
            },
            ...(input.adaptiveSnapshot && input.adaptiveImage
              ? {
                  adaptiveProvenance: {
                    schemaVersion: ADAPTIVE_EXECUTION_PROVENANCE_VERSION,
                    campaignId: input.campaign.id,
                    generationId: input.generation.id,
                    planId: input.adaptiveSnapshot.planId,
                    planRevision: input.adaptiveSnapshot.planRevision,
                    planDigest: input.adaptiveSnapshot.planDigest,
                    productProfileVersionId: input.adaptiveSnapshot.productProfileVersionId,
                    compilerVersion: input.adaptiveSnapshot.compilerVersion,
                    imagePlanId: input.adaptiveImage.imagePlanId,
                    slotId: input.slot.id,
                    ordinal: input.adaptiveImage.ordinal,
                    jobId: input.jobId,
                    attemptId,
                    workerRemoteId: receipt.remoteId,
                    workerProfileId: input.profile.id,
                    compiledPromptHash: input.adaptiveImage.compiledPromptHash,
                    referenceBindings: input.adaptiveImage.referenceBindings,
                    outputMediaId: assetId,
                    outputSha256: verified.sha256,
                    simulated: lockedJob.simulated,
                    status: 'SUCCEEDED',
                  },
                }
              : {}),
            ...(input.targetedRegeneration
              ? {
                  targetedRegeneration: input.targetedRegeneration,
                }
              : {}),
          };

          await tx.insertAssetAndVersion({
            projectId: input.campaign.projectId,
            uploadedBy: input.campaign.ownerUserId,
            assetId,
            storageKey: pendingIntent.storageKey,
            mimeType: verified.mime,
            sizeBytes: verified.sizeBytes,
            width: verified.width,
            height: verified.height,
            sha256: verified.sha256,
            provider: pendingIntent.provider,
            expectPending: pendingIntent.durable,
            version: {
              id: versionId,
              slotId: input.slot.id,
              attemptId,
              version: nextVersion,
              outputKind: 'IMAGE',
              artifactAssetId: assetId,
              thumbnailAssetId: null,
              reviewState: 'PENDING',
              exportEligible: false,
              provenance,
              createdAt: now,
            },
          });

          await tx.updateAttemptState({
            attemptId,
            state: 'SUCCEEDED',
            downloadExpiresAt: new Date(status.output.downloadExpiresAt),
            provenance,
            updatedAt: now,
          });

          const slotUpdated = await tx.updateSlotState({
            slotId: input.slot.id,
            expectedRevision: currentSlotRevision,
            jobState: 'REVIEW_REQUIRED',
            candidateVersionId: versionId,
            updatedAt: now,
          });
          if (!slotUpdated) {
            throw new DesignDomainError(
              'DESIGN_REVISION_CONFLICT',
              'Slot revision changed before generated artifact could be published.',
              false,
            );
          }

          if (input.mode === 'ASSET_REGEN') {
            await tx.transitionJobState({
              jobId: lockedJob.id,
              expectedRevision: lockedJob.revision,
              state: 'SUCCEEDED',
              stage: null,
              leaseToken: null,
              leaseExpiresAt: null,
              resultVersionId: versionId,
              errorCode: null,
              errorMessage: null,
              errorRetryable: null,
              completedAt: now,
              updatedAt: now,
            });
          }

          return 'published' as const;
        });
      } catch (txError) {
        const reconcile = await reconcileAndCleanupPendingAsset({
          store: this.store,
          media: this.media,
          intent: pendingIntent,
          reason: 'artifact_publish_tx_error',
          logger: this.logger,
        });
        if (reconcile === 'preserved_committed') {
          try {
            const committedVersion = await this.store.findAssetVersionByAttemptId?.(attemptId);
            const committedAttempt = await this.store.findAttemptById?.(attemptId);
            if (committedVersion && committedAttempt?.state === 'SUCCEEDED') {
              return;
            }
          } catch {
            // Fall through to rethrow txError without touching the committed blob.
          }
        }
        throw txError;
      }

      if (published !== 'published') {
        await reconcileAndCleanupPendingAsset({
          store: this.store,
          media: this.media,
          intent: pendingIntent,
          reason: published === 'cancelled' ? 'job_cancelled_before_publish' : 'job_fenced_before_publish',
          logger: this.logger,
        });
        throw new FencedJobError(published === 'cancelled');
      }
    } catch (error) {
      if (error instanceof FencedJobError) throw error;
      await this.recordSlotFailure(
        input.mode,
        input.jobId,
        input.leaseToken,
        input.slot.id,
        currentSlotRevision,
        attemptId,
        error,
      );
    }
  }

  private async recordSlotFailure(
    mode: 'CAMPAIGN' | 'ASSET_REGEN',
    jobId: string,
    leaseToken: string,
    slotId: string,
    slotRevision: number,
    attemptId: string,
    error: unknown,
  ): Promise<void> {
    const meta = readErrorMeta(error);

    const outcome = await this.store.transaction(async (tx) => {
      const lockedJob = await tx.lockJob(jobId);
      if (!lockedJob) return 'fenced' as const;
      const now = this.now();
      const slot = await tx.findSlotById(slotId);
      const cancelSlotState: DesignSlotState =
        mode === 'ASSET_REGEN' && slot?.currentVersionId ? 'READY' : 'CANCELLED';

      if (lockedJob.state === 'CANCEL_PENDING') {
        await tx.updateAttemptState({ attemptId, state: 'CANCELLED', updatedAt: now });
        await tx.updateSlotState({
          slotId,
          expectedRevision: slotRevision,
          jobState: cancelSlotState,
          updatedAt: now,
        });
        await this.settleCancelledInTx(tx, lockedJob, now);
        return 'cancelled' as const;
      }
      if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== leaseToken) {
        return 'fenced' as const;
      }

      if (meta.outcomeUnknown) {
        const jobState = lockedJob.attempt < lockedJob.maxAttempts ? 'FAILED_RETRYABLE' : 'FAILED_FINAL';
        await tx.updateAttemptState({
          attemptId,
          state: 'OUTCOME_UNKNOWN',
          errorCode: 'DESIGN_WORKER_OUTCOME_UNKNOWN',
          errorRetryable: false,
          updatedAt: now,
        });
        const nextSlotState: DesignSlotState =
          jobState === 'FAILED_FINAL' && mode === 'ASSET_REGEN' && slot?.currentVersionId
            ? 'READY'
            : jobState;
        await tx.updateSlotState({
          slotId,
          expectedRevision: slotRevision,
          jobState: nextSlotState,
          updatedAt: now,
        });
        await tx.transitionJobState({
          jobId: lockedJob.id,
          expectedRevision: lockedJob.revision,
          state: jobState,
          stage: null,
          leaseToken: null,
          leaseExpiresAt: null,
          errorCode: 'DESIGN_WORKER_OUTCOME_UNKNOWN',
          errorMessage: 'Worker epoch or receipt mismatch left attempt outcome unknown.',
          errorRetryable: false,
          completedAt: jobState === 'FAILED_FINAL' ? now : null,
          updatedAt: now,
        });
        return 'unknown' as const;
      }

      const canRetry = meta.retryable && lockedJob.attempt < lockedJob.maxAttempts;
      await tx.updateAttemptState({
        attemptId,
        state: canRetry ? 'FAILED_RETRYABLE' : 'FAILED_FINAL',
        errorCode: meta.code,
        errorRetryable: canRetry,
        updatedAt: now,
      });
      const nextSlotState: DesignSlotState = canRetry
        ? 'FAILED_RETRYABLE'
        : (mode === 'ASSET_REGEN' && slot?.currentVersionId ? 'READY' : 'FAILED_FINAL');
      await tx.updateSlotState({
        slotId,
        expectedRevision: slotRevision,
        jobState: nextSlotState,
        updatedAt: now,
      });

      if (mode === 'ASSET_REGEN') {
        await tx.transitionJobState({
          jobId: lockedJob.id,
          expectedRevision: lockedJob.revision,
          state: canRetry ? 'FAILED_RETRYABLE' : 'FAILED_FINAL',
          stage: null,
          leaseToken: null,
          leaseExpiresAt: null,
          errorCode: meta.code,
          errorMessage: error instanceof Error && error.message ? error.message : 'Slot regeneration failed.',
          errorRetryable: canRetry,
          completedAt: canRetry ? null : now,
          updatedAt: now,
        });
      }

      return 'ok' as const;
    });

    if (outcome === 'cancelled' || outcome === 'fenced' || outcome === 'unknown') {
      throw new FencedJobError(outcome === 'cancelled');
    }
  }

  private async cancelAttemptAndSlotInTx(
    jobId: string,
    slotId: string,
    expectedSlotRevision: number,
    attemptId: string,
    cancelSlotState: DesignSlotState,
  ): Promise<void> {
    await this.store.transaction(async (tx) => {
      const lockedJob = await tx.lockJob(jobId);
      if (!lockedJob) return;
      const now = this.now();
      await tx.updateAttemptState({ attemptId, state: 'CANCELLED', updatedAt: now });
      await tx.updateSlotState({
        slotId,
        expectedRevision: expectedSlotRevision,
        jobState: cancelSlotState,
        updatedAt: now,
      });
      if (lockedJob.state === 'CANCEL_PENDING') {
        await this.settleCancelledInTx(tx, lockedJob, now);
      }
    });
  }

  private async checkActiveOrCancel(jobId: string, leaseToken: string): Promise<boolean> {
    const job = await this.store.findJobById(jobId);
    if (!job) return false;
    if (job.state === 'CANCEL_PENDING') {
      await this.finalizeCancelledIfPending(jobId);
      return false;
    }
    return job.state === 'RUNNING' && job.leaseToken === leaseToken;
  }

  private async setStageAndContentStatus(
    jobId: string,
    leaseToken: string,
    generationId: string,
    stage: 'WRITING',
    contentStatus: DesignContentStatus,
    initialOutcome: StoredGenerationRecord['initialOutcome'],
  ): Promise<boolean> {
    return this.store.transaction(async (tx) => {
      const lockedJob = await tx.lockJob(jobId);
      if (!lockedJob) return false;
      const now = this.now();
      if (lockedJob.state === 'CANCEL_PENDING') {
        await this.settleCancelledInTx(tx, lockedJob, now);
        return false;
      }
      if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== leaseToken) {
        return false;
      }
      const lockedGeneration = await tx.lockGeneration(generationId);
      await tx.transitionJobState({
        jobId: lockedJob.id,
        expectedRevision: lockedJob.revision,
        state: 'RUNNING',
        stage,
        updatedAt: now,
      });
      await tx.updateGenerationOutcome({
        generationId,
        initialOutcome: lockedGeneration?.initialOutcome ?? initialOutcome,
        contentStatus,
        updatedAt: now,
      });
      return true;
    });
  }

  private async finalizeCancelledIfPending(jobId: string): Promise<void> {
    await this.store.transaction(async (tx) => {
      const lockedJob = await tx.lockJob(jobId);
      if (!lockedJob || lockedJob.state !== 'CANCEL_PENDING') return;
      await this.settleCancelledInTx(tx, lockedJob, this.now());
    });
  }

  private async settleCancelledInTx(
    tx: DesignGenerationTransaction,
    lockedJob: StoredJobRecord,
    now: Date,
  ): Promise<void> {
    if (lockedJob.operation === 'CAMPAIGN' && lockedJob.generationId) {
      const generation = await tx.lockGeneration(lockedJob.generationId);
      const slots = await tx.listSlotsByGeneration(lockedJob.generationId);
      const updatedSlots: { readonly jobState: DesignSlotState }[] = [];
      for (const slot of slots) {
        if (
          slot.jobState === 'QUEUED'
          || slot.jobState === 'RUNNING'
          || slot.jobState === 'VERIFYING'
          || slot.jobState === 'FAILED_RETRYABLE'
        ) {
          await tx.updateSlotState({
            slotId: slot.id,
            expectedRevision: slot.revision,
            jobState: 'CANCELLED',
            updatedAt: now,
          });
          updatedSlots.push({ jobState: 'CANCELLED' });
        } else {
          updatedSlots.push({ jobState: slot.jobState });
        }
      }
      if (generation) {
        const nextContentStatus: DesignContentStatus =
          generation.contentStatus === 'QUEUED'
          || generation.contentStatus === 'RUNNING'
          || generation.contentStatus === 'FAILED_RETRYABLE'
            ? 'CANCELLED'
            : generation.contentStatus;
        const outcome =
          aggregateCampaignOutcome({
            cancelledRun: true,
            slots: updatedSlots,
            contentStatus: nextContentStatus,
          }) ?? 'CANCELLED';
        await tx.updateGenerationOutcome({
          generationId: generation.id,
          initialOutcome: outcome,
          contentStatus: nextContentStatus,
          updatedAt: now,
        });
      }
    } else if (lockedJob.operation === 'ASSET_REGEN' && lockedJob.slotId) {
      const attempts = await tx.listAttemptsByJob(lockedJob.id);
      for (const attempt of attempts) {
        if (
          attempt.state === 'QUEUED'
          || attempt.state === 'STAGING'
          || attempt.state === 'SUBMITTING'
          || attempt.state === 'RUNNING'
          || attempt.state === 'VERIFYING'
        ) {
          await tx.updateAttemptState({ attemptId: attempt.id, state: 'CANCELLED', updatedAt: now });
        }
      }
      const slot = await tx.findSlotById(lockedJob.slotId);
      if (
        slot
        && (slot.jobState === 'QUEUED'
          || slot.jobState === 'RUNNING'
          || slot.jobState === 'VERIFYING'
          || slot.jobState === 'FAILED_RETRYABLE')
      ) {
        await tx.updateSlotState({
          slotId: slot.id,
          expectedRevision: slot.revision,
          jobState: slot.currentVersionId ? 'READY' : 'CANCELLED',
          updatedAt: now,
        });
      }
    } else if (lockedJob.operation === 'CONTENT_REGEN' && lockedJob.generationId) {
      const generation = await tx.lockGeneration(lockedJob.generationId);
      if (
        generation
        && (generation.contentStatus === 'QUEUED'
          || generation.contentStatus === 'RUNNING'
          || generation.contentStatus === 'FAILED_RETRYABLE')
      ) {
        const latestContent = await tx.findLatestContentVersion(generation.id);
        await tx.updateGenerationOutcome({
          generationId: generation.id,
          initialOutcome: generation.initialOutcome,
          contentStatus: latestContent ? 'READY' : 'CANCELLED',
          updatedAt: now,
        });
      }
    }

    await tx.transitionJobState({
      jobId: lockedJob.id,
      expectedRevision: lockedJob.revision,
      state: 'CANCELLED',
      stage: null,
      leaseToken: null,
      leaseExpiresAt: null,
      errorCode: null,
      errorMessage: null,
      errorRetryable: null,
      completedAt: now,
      updatedAt: now,
    });
  }

  private async failJobWithCas(
    jobId: string,
    leaseToken: string,
    error: unknown,
    fallbackMessage: string,
  ): Promise<void> {
    const meta = readErrorMeta(error);
    await this.store.transaction(async (tx) => {
      const lockedJob = await tx.lockJob(jobId);
      if (!lockedJob) return;
      const now = this.now();

      if (lockedJob.state === 'CANCEL_PENDING') {
        await this.settleCancelledInTx(tx, lockedJob, now);
        return;
      }
      if (lockedJob.state !== 'RUNNING' || lockedJob.leaseToken !== leaseToken) {
        return;
      }

      const retryable = !meta.outcomeUnknown && meta.retryable && lockedJob.attempt < lockedJob.maxAttempts;
      const finalFailure = !retryable && !meta.outcomeUnknown;
      const nextState = meta.outcomeUnknown
        ? (lockedJob.attempt < lockedJob.maxAttempts ? 'FAILED_RETRYABLE' : 'FAILED_FINAL')
        : retryable
          ? 'FAILED_RETRYABLE'
          : 'FAILED_FINAL';

      if (finalFailure && lockedJob.operation === 'CAMPAIGN' && lockedJob.generationId) {
        const generation = await tx.lockGeneration(lockedJob.generationId);
        const slots = await tx.listSlotsByGeneration(lockedJob.generationId);
        for (const slot of slots) {
          if (
            slot.jobState === 'QUEUED'
            || slot.jobState === 'RUNNING'
            || slot.jobState === 'VERIFYING'
            || slot.jobState === 'FAILED_RETRYABLE'
          ) {
            await tx.updateSlotState({
              slotId: slot.id,
              expectedRevision: slot.revision,
              jobState: 'FAILED_FINAL',
              updatedAt: now,
            });
          }
        }
        if (generation) {
          const nextContentStatus: DesignContentStatus =
            generation.contentStatus === 'QUEUED'
            || generation.contentStatus === 'RUNNING'
            || generation.contentStatus === 'FAILED_RETRYABLE'
              ? 'FAILED_FINAL'
              : generation.contentStatus;
          await tx.updateGenerationOutcome({
            generationId: generation.id,
            initialOutcome: generation.initialOutcome ?? 'FAILED',
            contentStatus: nextContentStatus,
            updatedAt: now,
          });
        }
      } else if (lockedJob.operation === 'ASSET_REGEN' && lockedJob.slotId) {
        const attempts = await tx.listAttemptsByJob(lockedJob.id);
        for (const attempt of attempts) {
          if (
            attempt.state === 'QUEUED'
            || attempt.state === 'STAGING'
            || attempt.state === 'SUBMITTING'
            || attempt.state === 'RUNNING'
            || attempt.state === 'VERIFYING'
          ) {
            await tx.updateAttemptState({
              attemptId: attempt.id,
              state: meta.outcomeUnknown ? 'OUTCOME_UNKNOWN' : nextState,
              errorCode: meta.code,
              errorRetryable: retryable,
              updatedAt: now,
            });
          }
        }
        const slot = await tx.findSlotById(lockedJob.slotId);
        if (
          slot
          && (slot.jobState === 'QUEUED'
            || slot.jobState === 'RUNNING'
            || slot.jobState === 'VERIFYING'
            || slot.jobState === 'FAILED_RETRYABLE')
        ) {
          await tx.updateSlotState({
            slotId: slot.id,
            expectedRevision: slot.revision,
            jobState:
              nextState === 'FAILED_RETRYABLE'
                ? 'FAILED_RETRYABLE'
                : (slot.currentVersionId ? 'READY' : 'FAILED_FINAL'),
            updatedAt: now,
          });
        }
      } else if (lockedJob.operation === 'CONTENT_REGEN' && lockedJob.generationId) {
        const generation = await tx.lockGeneration(lockedJob.generationId);
        if (
          generation
          && (generation.contentStatus === 'QUEUED'
            || generation.contentStatus === 'RUNNING'
            || generation.contentStatus === 'FAILED_RETRYABLE')
        ) {
          const latestContent = await tx.findLatestContentVersion(generation.id);
          await tx.updateGenerationOutcome({
            generationId: generation.id,
            initialOutcome: generation.initialOutcome,
            contentStatus:
              nextState === 'FAILED_RETRYABLE'
                ? 'FAILED_RETRYABLE'
                : (latestContent ? 'READY' : 'FAILED_FINAL'),
            updatedAt: now,
          });
        }
      }

      await tx.transitionJobState({
        jobId: lockedJob.id,
        expectedRevision: lockedJob.revision,
        state: nextState,
        stage: null,
        leaseToken: null,
        leaseExpiresAt: null,
        errorCode: meta.code,
        errorMessage: error instanceof Error && error.message ? error.message : fallbackMessage,
        errorRetryable: retryable,
        completedAt: nextState === 'FAILED_FINAL' ? now : null,
        updatedAt: now,
      });
    });
  }

  private pickWorkerProfile(profiles: readonly DesignWorkerProfile[]): DesignWorkerProfile {
    return (
      profiles.find((profile) =>
        profile.sizes.some((size) => size.width === 1024 && size.height === 1024),
      ) ?? profiles[0]!
    );
  }
}
