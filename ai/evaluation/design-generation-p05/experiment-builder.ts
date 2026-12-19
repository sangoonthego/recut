import { createHash } from 'node:crypto';
import { freeze } from '../../src/generation-preparation/generation-spec';
import type { CreativeContext, RequestedRole, UserCreativePreferences } from '../../src/design-generation/baseline-planner';
import {
  COMPILER_IMPLEMENTATION_FINGERPRINT,
  compileImagePromptWithTrace,
  compilerInputDigest,
  deriveExpectedMandatoryRequirements,
  verifyMandatorySemanticInvariants,
  type ExpectedMandatoryRequirement,
  type PromptCompilationTrace,
} from '../../src/design-generation/compiler';
import { designDigest, type Binding, type CompilerInput, type ImageSpec, type WorkerProfile } from '../../src/design-generation/contract';
import { buildValidatedEvidencePool } from '../../src/design-generation/evidence/evidence-pool';
import type { CampaignSelectedMediaInput } from '../../src/design-generation/evidence/input-coverage';
import { prepareDesignCampaign } from '../../src/design-generation/prepare-campaign';
import { resolvePromptCompilationContext } from '../../src/design-generation/prompt/compilation-context';
import { compileImagePromptV1 } from '../../src/design-generation/prompt/compiler-v1-baseline';
import { resolveConflictsAndDeduplicate } from '../../src/design-generation/prompt/conflict-resolution';
import { enforcePromptByteBudget, utf8ByteLength } from '../../src/design-generation/prompt/prompt-budget';
import { buildPromptInstructions } from '../../src/design-generation/prompt/prompt-instructions';
import { renderPromptInstructions } from '../../src/design-generation/prompt/prompt-renderer';
import { buildSemanticAlignmentSummary } from '../../src/design-generation/prompt/semantic-alignment';
import { getThemeVisualDna } from '../../src/design-generation/theme-dna';
import {
  buildNormalizedWorkerRequestPreview,
  validateCompilerPairIntegrity,
  type ConditionOutcomeForPair,
  type NormalizedWorkerRequestPreview,
  type PairIntegrityStatus,
  type PairIntegrityValidationResult,
} from './pair-integrity';
import type { ProductSelectionManifestEntry } from './product-selection';

export const P05_EXPERIMENT_ID = 'RECUT-DG-P05-E1-COMPILER-ONLY-PILOT-V1';
export const P05_EXPERIMENT_VERSION = 'p05-a.v1';
export const P05_RESEARCH_QUESTION =
  'Given identical validated creative intent, product evidence, reference conditioning, and generation settings, does Compiler v2.1 produce better visual outcomes than frozen Compiler v1?';

export const V1_FROZEN_FINGERPRINT = designDigest({
  compilerVersion: 'design-image-compiler.v1',
  templateVersion: 'design-image-blocks.v1',
  status: 'FROZEN_PRE_P04_BASELINE',
});

export const V1_SOURCE_FILES = ['ai/src/design-generation/prompt/compiler-v1-baseline.ts'] as const;
export const V21_SOURCE_FILES = [
  'ai/src/design-generation/compiler.ts',
  'ai/src/design-generation/prepare-campaign.ts',
  'ai/src/design-generation/prompt/compilation-context.ts',
  'ai/src/design-generation/prompt/prompt-instructions.ts',
  'ai/src/design-generation/prompt/conflict-resolution.ts',
  'ai/src/design-generation/prompt/prompt-budget.ts',
  'ai/src/design-generation/prompt/prompt-renderer.ts',
  'ai/src/design-generation/prompt/semantic-alignment.ts',
  'ai/src/design-generation/prompt/semantic-invariants.ts',
] as const;

export interface CompilerSourceProvenance {
  readonly gitHeadReported: string;
  readonly workingTreeDirtyNote: string;
  readonly provenanceCaptureMode: 'FILE_BYTES' | 'IN_PROCESS_COMPILED_FUNCTIONS';
  readonly v1FingerprintIsConstantPolicyDigest: true;
  readonly v21FingerprintIsConstantPolicyDigest: true;
  readonly v1SourceDigest: string;
  readonly v21SourceDigest: string;
  readonly unitDigests: Readonly<Record<string, string>>;
  readonly extraDependencyDigests?: Readonly<Record<string, string>>;
  readonly runtimeInfo?: {
    readonly nodeVersion: string;
    readonly sharpVersion?: string;
    readonly lockfileSha256?: string;
    readonly workerProfileSha256?: string;
  };
}

export type ComparisonGroup = 'COMMON_CAPABILITY_COMPARISON' | 'EXTENDED_CAPABILITY_COMPARISON';

export interface ExperimentFreezeManifest {
  readonly freezeVersion: 'p05-freeze.v1';
  readonly experimentId: string;
  readonly experimentVersion: string;
  readonly provenanceKind: 'REAL_HELD_OUT' | 'REAL_PENDING_OPERATOR_CONFIRMATION' | 'SYNTHETIC_DEMO_ONLY';
  readonly realBenchmarkReady: boolean;
  readonly manifestDigest: string;
  readonly artifactDigests: Readonly<Record<string, string>>;
  readonly freezeDigest: string;
}

export interface ExperimentManifestEntry {
  readonly experimentId: string;
  readonly experimentVersion: string;
  readonly researchQuestion: string;
  readonly conditionId: 'CONDITION_A_V1' | 'CONDITION_B_V2_1';
  readonly pairId: string;
  readonly benchmarkProductId: string;
  readonly requestedRole: RequestedRole;
  readonly effectiveRole: ImageSpec['effectiveRole'];
  readonly themeId: string;
  readonly themeRevision: string;
  readonly compilerVersion: string;
  readonly compilerImplementationFingerprint: string;
  readonly compilerSourceDigest: string;
  readonly inputEvidenceDigest: string;
  readonly campaignPlanDigest: string;
  readonly creativeConceptDigest: string;
  readonly assetSpecDigest: string;
  readonly referenceBindings: readonly Binding[];
  readonly referenceContentDigests: readonly string[];
  readonly referenceOrder: readonly string[];
  readonly promptText: string | null;
  readonly promptDigest: string | null;
  readonly promptBytes: number | null;
  readonly applicablePromptByteLimit: number;
  readonly compilationTrace: PromptCompilationTrace | 'UNAVAILABLE_IN_V1' | 'CONDITION_REJECTED';
  readonly generationSpec: ImageSpec | null;
  readonly generationSpecDigest: string | null;
  readonly workerRequestPreview: NormalizedWorkerRequestPreview | null;
  readonly workerProfileId: string;
  readonly modelDigest: string;
  readonly workflowDigest: string;
  readonly runtimeRevision: string;
  readonly seed: number;
  readonly resolution: { readonly width: number; readonly height: number };
  readonly sampling: { readonly steps: number; readonly guidance: number; readonly sampler: string; readonly scheduler: string };
  readonly pairIntegrityStatus: PairIntegrityStatus;
  readonly comparisonGroup: ComparisonGroup;
  readonly expectedMandatoryRequirements:
    | readonly Pick<ExpectedMandatoryRequirement, 'requirementId' | 'semanticKey' | 'upstreamSource'>[]
    | 'UNAVAILABLE_IN_V1';
  readonly knownLimitations: readonly string[];
  readonly executionStatus: 'READY_OFFLINE_NOT_EXECUTED' | 'CONDITION_REJECTED';
}

export interface BenchmarkProductExperimentInput {
  readonly selection: ProductSelectionManifestEntry;
  readonly context: CreativeContext;
  readonly mediaInputs: readonly CampaignSelectedMediaInput[];
  readonly primaryMediaId: string;
  readonly userIntent?: UserCreativePreferences;
  readonly baseSeed: number;
  readonly themeSelectionRationale: string;
}

export interface ControlledExperimentBundle {
  readonly experimentId: string;
  readonly experimentVersion: string;
  readonly researchQuestion: string;
  readonly provenanceKind: 'REAL_HELD_OUT' | 'REAL_PENDING_OPERATOR_CONFIRMATION' | 'SYNTHETIC_DEMO_ONLY';
  readonly realBenchmarkReady: boolean;
  readonly sourceProvenance: CompilerSourceProvenance;
  readonly products: readonly ProductSelectionManifestEntry[];
  readonly entries: readonly ExperimentManifestEntry[];
  readonly pairReports: readonly PairIntegrityValidationResult[];
  readonly manifestDigest: string;
  readonly knownLimitations: readonly string[];
}

const SECRET_LEAK_RE = /(?:Bearer\s+[A-Za-z0-9._-]{8,}|sk-[A-Za-z0-9_-]{8,}|(?:token|signature|sig|secret|key)=[A-Za-z0-9._-]{6,})/i;

function captureInProcessUnitContents(): Readonly<Record<string, string>> {
  return {
    'ai/src/design-generation/prompt/compiler-v1-baseline.ts': String(compileImagePromptV1),
    'ai/src/design-generation/compiler.ts': String(compileImagePromptWithTrace),
    'ai/src/design-generation/prepare-campaign.ts': String(prepareDesignCampaign),
    'ai/src/design-generation/prompt/compilation-context.ts': String(resolvePromptCompilationContext),
    'ai/src/design-generation/prompt/prompt-instructions.ts': String(buildPromptInstructions),
    'ai/src/design-generation/prompt/conflict-resolution.ts': String(resolveConflictsAndDeduplicate),
    'ai/src/design-generation/prompt/prompt-budget.ts': String(enforcePromptByteBudget),
    'ai/src/design-generation/prompt/prompt-renderer.ts': String(renderPromptInstructions),
    'ai/src/design-generation/prompt/semantic-alignment.ts': String(buildSemanticAlignmentSummary),
    'ai/src/design-generation/prompt/semantic-invariants.ts': `${String(deriveExpectedMandatoryRequirements)}\n${String(verifyMandatorySemanticInvariants)}`,
  };
}

/**
 * Pure deterministic compiler provenance calculator respecting AI boundary rules (zero node:fs).
 * Accepts raw on-disk file contents when provided by an external host, or hashes live compiled
 * function bodies in-process so any working-tree implementation change updates source digests.
 */
export function computeCompilerSourceProvenance(options: {
  readonly sourceContents?: Readonly<Record<string, Buffer | string>>;
  readonly extraDependencyContents?: Readonly<Record<string, Buffer | string>>;
  readonly runtimeInfo?: CompilerSourceProvenance['runtimeInfo'];
  readonly gitHeadReported?: string;
  readonly workingTreeDirtyNote?: string;
} = {}): CompilerSourceProvenance {
  const mode = options.sourceContents ? 'FILE_BYTES' : 'IN_PROCESS_COMPILED_FUNCTIONS';
  const rawContents = options.sourceContents ?? captureInProcessUnitContents();
  const unitDigests: Record<string, string> = {};
  for (const rel of [...V1_SOURCE_FILES, ...V21_SOURCE_FILES]) {
    const content = rawContents[rel];
    if (content === undefined) {
      throw new Error(`DESIGN_PROVENANCE_SOURCE_MISSING:${rel}`);
    }
    unitDigests[rel] = createHash('sha256').update(content).digest('hex');
  }
  const extraDependencyDigests: Record<string, string> | undefined = options.extraDependencyContents
    ? Object.fromEntries(
      Object.entries(options.extraDependencyContents)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, createHash('sha256').update(v).digest('hex')]),
    )
    : undefined;
  const v1SourceDigest = designDigest(Object.fromEntries(V1_SOURCE_FILES.map(f => [f, unitDigests[f]])));
  const v21SourceDigest = designDigest({
    compilerUnits: Object.fromEntries(V21_SOURCE_FILES.map(f => [f, unitDigests[f]])),
    ...(extraDependencyDigests ? { extraDependencyDigests } : {}),
  });
  return freeze({
    gitHeadReported: options.gitHeadReported ?? 'UNKNOWN',
    workingTreeDirtyNote: options.workingTreeDirtyNote ?? 'Implementation digests computed directly from active working-tree units.',
    provenanceCaptureMode: mode,
    v1FingerprintIsConstantPolicyDigest: true,
    v21FingerprintIsConstantPolicyDigest: true,
    v1SourceDigest,
    v21SourceDigest,
    unitDigests,
    ...(extraDependencyDigests ? { extraDependencyDigests } : {}),
    ...(options.runtimeInfo ? { runtimeInfo: options.runtimeInfo } : {}),
  });
}

export function buildExperimentFreezeManifest(
  bundle: ControlledExperimentBundle,
  artifactDigests: Readonly<Record<string, string>>,
): ExperimentFreezeManifest {
  const sortedDigests = Object.fromEntries(
    Object.entries(artifactDigests).sort(([a], [b]) => a.localeCompare(b)),
  );
  const unsigned = {
    freezeVersion: 'p05-freeze.v1' as const,
    experimentId: bundle.experimentId,
    experimentVersion: bundle.experimentVersion,
    provenanceKind: bundle.provenanceKind,
    realBenchmarkReady: bundle.realBenchmarkReady,
    manifestDigest: bundle.manifestDigest,
    artifactDigests: sortedDigests,
  };
  return freeze({
    ...unsigned,
    freezeDigest: designDigest(unsigned),
  });
}

function detectBaselineRepresentationLimitations(
  v1PromptText: string,
  userIntent: UserCreativePreferences | undefined,
): readonly string[] {
  const notes: string[] = [];
  if (userIntent?.explicitRestrictions && userIntent.explicitRestrictions.length > 0) {
    const missing = userIntent.explicitRestrictions.filter(r => !v1PromptText.toLowerCase().includes(r.toLowerCase()));
    if (missing.length > 0) {
      notes.push(`Frozen Compiler v1 cannot represent structured explicitRestrictions (${missing.join(', ')}) outside AssetSpec.`);
    }
  }
  if (userIntent?.intentionalConsistency) {
    notes.push('Frozen Compiler v1 does not emit explicit intentionalConsistency clause from ResolvedCreativeIntent.');
  }
  return notes;
}

/**
 * Freezes the common validated CampaignPlan, CreativeConcept, AssetSpec, and reference bindings
 * before branching into Condition A (v1) and Condition B (v2.1), validating pair integrity on every slot.
 */
export function buildControlledExperimentBundle(options: {
  readonly sourceContents?: Readonly<Record<string, Buffer | string>>;
  readonly extraDependencyContents?: Readonly<Record<string, Buffer | string>>;
  readonly runtimeInfo?: CompilerSourceProvenance['runtimeInfo'];
  readonly gitHeadReported?: string;
  readonly profile: WorkerProfile;
  readonly products: readonly BenchmarkProductExperimentInput[];
  readonly dryRunEpoch?: string;
  readonly dryRunDeadlineAt?: string;
  readonly requireRealData?: boolean;
}): ControlledExperimentBundle {
  if (options.requireRealData) {
    if (options.products.length === 0) {
      throw new Error('DESIGN_REAL_DATA_REQUIRED:no_products');
    }
    const invalid = options.products.filter(
      p => p.selection.provenanceKind === 'SYNTHETIC' || p.selection.heldOutStatus !== 'VERIFIED_DISJOINT',
    );
    if (invalid.length > 0) {
      throw new Error(`DESIGN_REAL_DATA_REQUIRED:${invalid.map(i => i.selection.benchmarkProductId).join(',')}`);
    }
  }
  const sourceProvenance = computeCompilerSourceProvenance({
    sourceContents: options.sourceContents,
    extraDependencyContents: options.extraDependencyContents,
    runtimeInfo: options.runtimeInfo,
    gitHeadReported: options.gitHeadReported,
  });
  const dryRunEpoch = options.dryRunEpoch ?? 'dryrun_epoch_offline_01';
  const dryRunDeadlineAt = options.dryRunDeadlineAt ?? '2026-12-31T23:59:59.000Z';

  const entries: ExperimentManifestEntry[] = [];
  const pairReports: PairIntegrityValidationResult[] = [];
  let pairSeq = 0;

  for (const prod of options.products) {
    const pool = buildValidatedEvidencePool({
      inputRevision: `p05a-${prod.selection.benchmarkProductId}`,
      textual: {
        brand: prod.context.profile.facts.brand,
        name: prod.context.profile.facts.name,
        category: prod.context.profile.facts.category,
        productType: prod.context.profile.facts.productType,
        themeId: prod.context.settings.themeId,
        requestedRoles: prod.context.settings.requestedRoles,
        explicitRestrictions: prod.userIntent?.explicitRestrictions,
      },
      mediaInputs: prod.mediaInputs,
      primaryMediaId: prod.primaryMediaId,
      profile: options.profile,
    });

    // Freeze common validated plan, concepts, and reference bindings ONCE before branching into A and B.
    const preparedB = prepareDesignCampaign({
      context: prod.context,
      references: pool.availableReferences,
      primaryMediaId: prod.primaryMediaId,
      evidencePool: pool,
      userIntent: prod.userIntent,
      profile: options.profile,
      baseSeed: prod.baseSeed,
    });

    const themeDna = getThemeVisualDna(prod.context.settings.themeId);
    const themeRevision = designDigest(themeDna).slice(0, 16);
    const inputEvidenceDigest = designDigest({
      productId: prod.selection.benchmarkProductId,
      contextDigest: designDigest(prod.context),
      poolDigest: designDigest(pool.coverageLedger),
      userIntent: prod.userIntent ?? null,
    });

    for (let idx = 0; idx < preparedB.slots.length; idx += 1) {
      pairSeq += 1;
      const pairId = `P05_PAIR_${String(pairSeq).padStart(2, '0')}`;
      const slotB = preparedB.slots[idx];
      const asset = preparedB.plan.assets[idx];
      const concept = preparedB.selectedConcepts[idx];
      const assetSpecDigest = designDigest(asset);
      const creativeConceptDigest = designDigest(concept);
      const refOrder = slotB.bindings.map((b, i) => `images.image${i}:${b.mediaId}:${b.role}`);
      const refDigests = slotB.bindings.map(b => b.sha256);
      const refMeta = slotB.bindings.map(b => {
        const match = prod.mediaInputs.find(m => m.mediaId === b.mediaId);
        return {
          sha256: b.sha256,
          sizeBytes: match?.sizeBytes ?? 1,
          mime: (match?.mimeType as 'image/jpeg' | 'image/png' | 'image/webp' | undefined) ?? 'image/png',
        };
      });

      const payload: Omit<CompilerInput, 'inputDigest'> = {
        context: prod.context,
        plan: preparedB.plan,
        bindings: [...slotB.bindings],
        slotId: slotB.slotId,
        modelProfileId: options.profile.id,
        workflowDigest: options.profile.workflowDigest,
        modelDigest: options.profile.modelDigest,
        limits: {
          maxPromptBytes: options.profile.maxPromptBytes,
          maxPromptTokens: options.profile.maxPromptBytes,
          constraintsVersion: slotB.spec.prompt.constraintsVersion,
        },
        inference: slotB.spec.inference,
      };
      const ci: CompilerInput = { ...payload, inputDigest: compilerInputDigest(payload) };

      let v1Spec: ImageSpec | null = null;
      let v1Preview: NormalizedWorkerRequestPreview | null = null;
      let v1Error: string | undefined;
      let v1Limitations: readonly string[] = [];
      try {
        v1Spec = compileImagePromptV1(ci);
        v1Preview = buildNormalizedWorkerRequestPreview({
          spec: v1Spec,
          attemptId: `${pairId}_A_${v1Spec.specDigest.slice(0, 12)}`,
          expectedWorkerEpoch: dryRunEpoch,
          deadlineAt: dryRunDeadlineAt,
          referenceMeta: refMeta,
          profile: options.profile,
        });
        v1Limitations = detectBaselineRepresentationLimitations(v1Spec.prompt.text, prod.userIntent);
      } catch (err) {
        v1Error = err instanceof Error ? err.message : String(err);
      }

      const v21Preview = buildNormalizedWorkerRequestPreview({
        spec: slotB.spec,
        attemptId: `${pairId}_B_${slotB.spec.specDigest.slice(0, 12)}`,
        expectedWorkerEpoch: dryRunEpoch,
        deadlineAt: dryRunDeadlineAt,
        referenceMeta: refMeta,
        profile: options.profile,
      });

      const condA: ConditionOutcomeForPair = {
        conditionId: 'CONDITION_A_V1',
        status: v1Spec ? 'COMPILED' : 'REJECTED',
        rejectionError: v1Error,
        compilerVersion: v1Spec?.prompt.compilerVersion,
        compilerImplementationFingerprint: V1_FROZEN_FINGERPRINT,
        compilerSourceDigest: sourceProvenance.v1SourceDigest,
        campaignPlanDigest: preparedB.planDigest,
        assetSpecDigest,
        inputEvidenceDigest,
        assetSpec: asset,
        spec: v1Spec ?? undefined,
        workerRequestPreview: v1Preview ?? undefined,
        referenceBindings: slotB.bindings,
        referenceOrder: refOrder,
        referenceContentDigests: refDigests,
        representationLimitations: v1Limitations,
      };
      const condB: ConditionOutcomeForPair = {
        conditionId: 'CONDITION_B_V2_1',
        status: 'COMPILED',
        compilerVersion: slotB.spec.prompt.compilerVersion,
        compilerImplementationFingerprint: COMPILER_IMPLEMENTATION_FINGERPRINT,
        compilerSourceDigest: sourceProvenance.v21SourceDigest,
        campaignPlanDigest: preparedB.planDigest,
        assetSpecDigest,
        inputEvidenceDigest,
        assetSpec: asset,
        spec: slotB.spec,
        workerRequestPreview: v21Preview,
        referenceBindings: slotB.bindings,
        referenceOrder: refOrder,
        referenceContentDigests: refDigests,
        representationLimitations: [],
      };

      const pairReport = validateCompilerPairIntegrity({ pairId, conditionA: condA, conditionB: condB });
      pairReports.push(pairReport);

      const common = {
        experimentId: P05_EXPERIMENT_ID,
        experimentVersion: P05_EXPERIMENT_VERSION,
        researchQuestion: P05_RESEARCH_QUESTION,
        pairId,
        benchmarkProductId: prod.selection.benchmarkProductId,
        requestedRole: slotB.requestedRole,
        effectiveRole: slotB.effectiveRole,
        themeId: prod.context.settings.themeId,
        themeRevision,
        inputEvidenceDigest,
        campaignPlanDigest: preparedB.planDigest,
        creativeConceptDigest,
        assetSpecDigest,
        referenceBindings: slotB.bindings,
        referenceContentDigests: refDigests,
        referenceOrder: refOrder,
        applicablePromptByteLimit: options.profile.maxPromptBytes,
        workerProfileId: options.profile.id,
        modelDigest: options.profile.modelDigest,
        workflowDigest: options.profile.workflowDigest,
        runtimeRevision: options.profile.runtimeRevision,
        seed: slotB.spec.inference.seed,
        resolution: { width: slotB.spec.inference.width, height: slotB.spec.inference.height },
        sampling: {
          steps: slotB.spec.inference.steps,
          guidance: slotB.spec.inference.guidance,
          sampler: slotB.spec.inference.sampler,
          scheduler: slotB.spec.inference.scheduler,
        },
        pairIntegrityStatus: pairReport.status,
        comparisonGroup: (pairReport.status === 'BASELINE_REPRESENTATION_LIMITATION'
          ? 'EXTENDED_CAPABILITY_COMPARISON'
          : 'COMMON_CAPABILITY_COMPARISON') as ComparisonGroup,
      };

      entries.push(freeze({
        ...common,
        conditionId: 'CONDITION_A_V1',
        compilerVersion: v1Spec?.prompt.compilerVersion ?? 'design-image-compiler.v1',
        compilerImplementationFingerprint: V1_FROZEN_FINGERPRINT,
        compilerSourceDigest: sourceProvenance.v1SourceDigest,
        promptText: v1Spec?.prompt.text ?? null,
        promptDigest: v1Spec?.prompt.textDigest ?? null,
        promptBytes: v1Spec ? utf8ByteLength(v1Spec.prompt.text) : null,
        compilationTrace: v1Spec ? 'UNAVAILABLE_IN_V1' : 'CONDITION_REJECTED',
        generationSpec: v1Spec,
        generationSpecDigest: v1Spec?.specDigest ?? null,
        workerRequestPreview: v1Preview,
        expectedMandatoryRequirements: 'UNAVAILABLE_IN_V1',
        knownLimitations: [
          'Frozen Compiler v1 lacks PromptCompilationTrace, mandatory semantic invariant verification, and conservative reference metadata.',
          ...v1Limitations,
          ...(v1Error ? [`Condition A rejected with error: ${v1Error}`] : []),
          'GPU inference NOT_RUN; tokenizer count NOT_MEASURED.',
        ],
        executionStatus: v1Spec ? 'READY_OFFLINE_NOT_EXECUTED' : 'CONDITION_REJECTED',
      }));

      entries.push(freeze({
        ...common,
        conditionId: 'CONDITION_B_V2_1',
        compilerVersion: slotB.spec.prompt.compilerVersion,
        compilerImplementationFingerprint: COMPILER_IMPLEMENTATION_FINGERPRINT,
        compilerSourceDigest: sourceProvenance.v21SourceDigest,
        promptText: slotB.spec.prompt.text,
        promptDigest: slotB.spec.prompt.textDigest,
        promptBytes: utf8ByteLength(slotB.spec.prompt.text),
        compilationTrace: slotB.compilationTrace,
        generationSpec: slotB.spec,
        generationSpecDigest: slotB.spec.specDigest,
        workerRequestPreview: v21Preview,
        expectedMandatoryRequirements: slotB.compilationTrace.mandatoryInvariants.records.map(r => ({
          requirementId: r.requirementId,
          semanticKey: r.semanticKey,
          upstreamSource: r.upstreamSource,
        })),
        knownLimitations: [
          'Model-level reference indexing TODO_VERIFY; GPU inference NOT_RUN; tokenizer count NOT_MEASURED.',
          ...prod.selection.knownLimitations,
        ],
        executionStatus: 'READY_OFFLINE_NOT_EXECUTED',
      }));
    }
  }

  const allProductsRealReady =
    options.products.length > 0
    && options.products.every(p => p.selection.eligibleForRealBenchmark);
  const allProductsRealPendingOperator =
    !allProductsRealReady
    && options.products.length > 0
    && options.products.every(
      p => p.selection.provenanceKind === 'REAL_AUTHORIZED'
        && p.selection.heldOutStatus === 'VERIFIED_DISJOINT'
        && (p.selection.rightsOrAuthorizationStatus === 'EXPLICIT_LICENSE_AUTHORIZED'
          || p.selection.rightsOrAuthorizationStatus === 'OPERATOR_AUTHORIZED'),
    );
  const provenanceKind: ControlledExperimentBundle['provenanceKind'] = allProductsRealReady
    ? 'REAL_HELD_OUT'
    : allProductsRealPendingOperator
      ? 'REAL_PENDING_OPERATOR_CONFIRMATION'
      : 'SYNTHETIC_DEMO_ONLY';
  const knownLimitations = [
    ...(allProductsRealReady
      ? []
      : allProductsRealPendingOperator
        ? ['OPERATOR_IDENTITY_CONFIRMATION_PENDING: real CC BY-SA 3.0 product references are acquired, disjointness-verified, and visually reviewed by agent; explicit human operator confirmation is required before P05-B live GPU execution.']
        : ['REAL_HELD_OUT_REFERENCES_UNAVAILABLE: bundle uses synthetic fixtures for offline tooling verification only.']),
    'COMPILER_IMPLEMENTATION_FINGERPRINT is a constant policy digest; compilerSourceDigest provides actual source-file SHA-256 verification.',
    'Live GPU inference is disabled (NOT_RUN); visual quality and model-level reference indexing remain NOT_MEASURED / TODO_VERIFY.',
  ];

  const unsignedBundle = {
    experimentId: P05_EXPERIMENT_ID,
    experimentVersion: P05_EXPERIMENT_VERSION,
    researchQuestion: P05_RESEARCH_QUESTION,
    provenanceKind,
    realBenchmarkReady: allProductsRealReady,
    sourceProvenance,
    products: options.products.map(p => p.selection),
    entries,
    pairReports,
    knownLimitations,
  };

  if (SECRET_LEAK_RE.test(JSON.stringify(unsignedBundle))) {
    throw new Error('DESIGN_P05_SHAREABLE_SECRET_LEAK');
  }

  return freeze({
    ...unsignedBundle,
    manifestDigest: designDigest(unsignedBundle),
  });
}
