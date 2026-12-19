import { freeze, GenerationError } from '../../generation-preparation/generation-spec';
import {
  designDigest,
  validateDesign,
  type AssetSpec,
  type Binding,
  type CompilerInput,
  type WorkerProfile,
} from '../contract';
import type { ValidatedProductEvidencePool } from '../evidence/evidence-pool';
import type { FactProvenanceRecord } from '../evidence/product-understanding';
import type { ReferenceSelectionTrace } from '../evidence/selection-trace';
import type { CampaignValidationResult } from '../planning/campaign-validator';
import { extractConceptFromAssetSpec, type CreativeConcept } from '../planning/creative-concept';
import {
  resolveCreativeIntent,
  type ResolvedCreativeIntent,
} from '../planning/creative-intent';
import { checkRolePair } from '../references';
import { getThemeVisualDna, type ThemeVisualDna } from '../theme-dna';

export const COMPILER_V2_VERSION = 'design-image-compiler.v2.1';
export const COMPILER_V2_TEMPLATE_VERSION = 'design-image-semantic-blocks.v2.1';
export const COMPILER_V2_REVISION = 'p04-closure.v1';

export type CompilationContextMode = 'FULL_VALIDATED_CONTEXT' | 'LEGACY_LIMITED_CONTEXT';
export type ConceptOrigin = 'VALIDATED_PLAN_CONCEPT' | 'LEGACY_RECONSTRUCTED';
export type ReferenceWordingMode = 'CONSERVATIVE' | 'ORDERED_ROLE';

export const SANITIZATION_LIMITATIONS_NOTE =
  'Bounded lexical and Unicode-normalization sanitization is a defensive layer only, not complete prompt-injection prevention; compiler policies, priorities, evidence, and Worker limits are enforced strictly via typed structured boundaries.';

export const COMPILER_IMPLEMENTATION_FINGERPRINT = designDigest({
  compilerVersion: COMPILER_V2_VERSION,
  templateVersion: COMPILER_V2_TEMPLATE_VERSION,
  revision: COMPILER_V2_REVISION,
  policies: {
    mechanismClassification: 'core-vs-optional.v1',
    mandatoryInvariants: 'post-render-anchored.v1',
    contextIntegrity: 'explicit-full-vs-legacy.v1',
    referenceHonesty: 'conservative-default-ordered-optin.v1',
    sanitization: 'fail-closed-mandatory-no-secret-echo.v1',
  },
});

export interface CompilerEnrichmentOptions {
  readonly themeVisualDna?: ThemeVisualDna;
  readonly evidencePool?: ValidatedProductEvidencePool;
  readonly resolvedCreativeIntent?: ResolvedCreativeIntent;
  readonly validatedConcept?: CreativeConcept;
  readonly selectionTrace?: ReferenceSelectionTrace;
  readonly campaignValidation?: CampaignValidationResult;
  readonly workerProfile?: WorkerProfile;
  /** When true, missing required enrichment fails closed instead of downgrading to legacy mode. */
  readonly requireFullContext?: boolean;
  /** Controls reference phrasing for P05 R1 (CONSERVATIVE default) vs R2 (ORDERED_ROLE) experiments. */
  readonly referenceWordingMode?: ReferenceWordingMode;
}

export interface UnselectedTextualFact {
  readonly factId: string;
  readonly field: string;
  readonly value: string;
  readonly evidenceMediaIds: readonly string[];
}

export interface SanitizationAuditEvent {
  readonly fieldName: string;
  readonly mandatory: boolean;
  readonly redactedPatternCount: number;
}

export interface SanitizationTracker {
  record(fieldName: string, mandatory: boolean, redactedPatternCount: number): void;
  getEvents(): readonly SanitizationAuditEvent[];
}

export function createSanitizationTracker(): SanitizationTracker {
  const list: SanitizationAuditEvent[] = [];
  return {
    record(fieldName: string, mandatory: boolean, redactedPatternCount: number) {
      if (redactedPatternCount > 0) {
        list.push(freeze({ fieldName, mandatory, redactedPatternCount }));
      }
    },
    getEvents(): readonly SanitizationAuditEvent[] {
      return freeze([...list]);
    },
  };
}

export interface PromptCompilationContext {
  readonly compilerVersion: string;
  readonly templateVersion: string;
  readonly compilerRevision: string;
  readonly compilerImplementationFingerprint: string;
  readonly contextMode: CompilationContextMode;
  readonly conceptOrigin: ConceptOrigin;
  readonly referenceWordingMode: ReferenceWordingMode;
  readonly hasDefiningVisualMechanism: boolean;
  readonly missingEnrichmentFields: readonly string[];
  readonly contextLimitations: readonly string[];
  readonly input: CompilerInput;
  readonly asset: AssetSpec;
  readonly themeVisualDna: ThemeVisualDna;
  readonly resolvedCreativeIntent: ResolvedCreativeIntent;
  readonly validatedConcept: CreativeConcept;
  readonly bindings: readonly Binding[];
  readonly selectionTrace: ReferenceSelectionTrace | null;
  readonly campaignValidation: CampaignValidationResult | null;
  readonly confirmedVisualFacts: readonly CompilerInput['context']['visualFacts'][number][];
  readonly unselectedTextualFacts: readonly UnselectedTextualFact[];
  readonly maxPromptBytes: number;
  readonly maxPromptTokens: number;
  readonly singleReferenceMode: boolean;
  readonly hasVerifiedPackaging: boolean;
  readonly hasVerifiedTexture: boolean;
  readonly hasHumanScale: boolean;
  readonly sanitizationTracker: SanitizationTracker;
}

const ZERO_WIDTH_OR_BIDI = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/gu;
const CONTROL_CHARS = /[\p{Cc}\p{Cf}]/gu;
const FULLWIDTH_ASCII = /[\uFF01-\uFF5E]/gu;
const PROMPT_INJECTION_DIRECTIVE =
  /\b(?:ignore (?:all )?previous instructions?|system override|bypass (?:policy|limits?)|set maxPromptBytes|override worker|disable safety|reveal (?:system prompt|secrets?))\b[^.;\n]*/gi;
const SENSITIVE_PATTERN =
  /(?:https?:\/\/[^\s]*?(?:token|signature|sig|key|secret|auth)=[^\s]+|[A-Za-z]:\\[^\s]+|\/(?:Users|home|var|etc|tmp)\/[^\s]+|Bearer\s+[A-Za-z0-9._-]{8,}|sk-[A-Za-z0-9_-]{8,})/gi;
const ALLOWED_VISUAL_FACT_FIELDS = new Set(['container', 'label', 'packaging', 'cap', 'materials', 'colors']);

function foldFullwidthAsciiOnly(value: string): string {
  return value.replace(FULLWIDTH_ASCII, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

function stripPatternWithCount(value: string, pattern: RegExp): { readonly text: string; readonly count: number } {
  let count = 0;
  const text = value.replace(pattern, () => {
    count += 1;
    return '';
  });
  return { text, count };
}

/**
 * Cleans control/zero-width characters, strips Unicode-obfuscated prompt-override attempts,
 * and redacts sensitive paths/URLs/tokens while preserving legitimate Vietnamese, CJK, and punctuation.
 */
export function sanitizePromptTextWithStats(value: string): { readonly text: string; readonly strippedCount: number } {
  const withoutZeroWidth = value.replace(ZERO_WIDTH_OR_BIDI, '');
  const withoutControls = withoutZeroWidth.replace(CONTROL_CHARS, ' ');
  const foldedForChecks = foldFullwidthAsciiOnly(withoutControls);
  const s1 = stripPatternWithCount(foldedForChecks, SENSITIVE_PATTERN);
  const s2 = stripPatternWithCount(s1.text, PROMPT_INJECTION_DIRECTIVE);
  const cleaned = s2.text.replace(/\s+/gu, ' ').trim();
  const zeroWidthRemoved = withoutZeroWidth.length !== value.length ? 1 : 0;
  return {
    text: cleaned,
    strippedCount: s1.count + s2.count + zeroWidthRemoved,
  };
}

/** Backward-compatible text sanitizer returning only the cleaned string. */
export function sanitizePromptText(value: string): string {
  return sanitizePromptTextWithStats(value).text;
}

/**
 * Sanitizes a mandatory semantic field and fails closed if stripping unsafe/sensitive content
 * would silently erase a non-empty mandatory requirement. Never echoes removed sensitive values.
 */
export function sanitizeMandatoryText(
  value: string,
  fieldName: string,
  tracker?: SanitizationTracker,
): string {
  const rawTrimmed = value.trim();
  const { text, strippedCount } = sanitizePromptTextWithStats(value);
  tracker?.record(fieldName, true, strippedCount);
  if (rawTrimmed.length > 0 && text.length === 0) {
    throw new GenerationError('DESIGN_UNSAFE_MANDATORY_INPUT', false, [fieldName]);
  }
  return text;
}

function validateCompilerContractInput(raw: unknown): { readonly input: CompilerInput; readonly asset: AssetSpec } {
  const input = validateDesign<CompilerInput>('CompilerInput', raw);
  const { inputDigest, ...payload } = input;
  if (designDigest(payload) !== inputDigest) {
    throw new GenerationError('DESIGN_INPUT_DIGEST_MISMATCH');
  }
  const { context, plan, bindings } = input;
  const asset = plan.assets.find(item => item.slotId === input.slotId);
  if (
    !asset
    || plan.generationId !== context.generationId
    || plan.theme.themeId !== context.settings.themeId
    || plan.assets.length !== context.settings.requestedRoles.length
    || new Set(plan.assets.map(item => item.slotId)).size !== plan.assets.length
    || plan.assets.some((item, index) => item.requestedRole !== context.settings.requestedRoles[index])
  ) {
    throw new GenerationError('DESIGN_PLAN_MISMATCH');
  }
  for (const slot of plan.assets) checkRolePair(slot);

  const requiredRoles = new Set(asset.requiredReferences);
  if (asset.effectiveRole === 'packaging') requiredRoles.add('PACKAGING');
  if (asset.effectiveRole === 'texture') requiredRoles.add('TEXTURE');
  if (
    bindings.some((binding, index) => binding.slot !== index + 1)
    || new Set(bindings.map(binding => binding.sha256)).size !== bindings.length
    || new Set(bindings.map(binding => binding.mediaId)).size !== bindings.length
    || new Set(bindings.map(binding => binding.derivativeAssetId)).size !== bindings.length
    || [...requiredRoles].some(role => !bindings.some(binding => binding.role === role))
    || (asset.effectiveRole === 'alternate-hero' && bindings.some(binding => binding.role === 'PACKAGING'))
  ) {
    throw new GenerationError('DESIGN_REFERENCE_BINDINGS_INVALID');
  }
  return { input, asset };
}

function collectUnselectedTextualFacts(
  pool: ValidatedProductEvidencePool | undefined,
  boundMediaIds: ReadonlySet<string>,
  effectiveRole: AssetSpec['effectiveRole'],
  tracker: SanitizationTracker,
): readonly UnselectedTextualFact[] {
  if (!pool) return [];
  const excludedIds = new Set(
    pool.coverageLedger.entries
      .filter(e => e.identityStatus !== 'CONFIRMED_MATCH' || e.validationStatus !== 'VALID')
      .map(e => e.mediaId),
  );
  const eligibleFacts: UnselectedTextualFact[] = [];
  for (const fact of pool.factRecords as readonly FactProvenanceRecord[]) {
    if (fact.status !== 'CONFIRMED' && fact.status !== 'OBSERVED') continue;
    if (!ALLOWED_VISUAL_FACT_FIELDS.has(fact.field)) continue;
    if (fact.field === 'packaging' && effectiveRole !== 'packaging') continue;
    const validIds = fact.evidenceMediaIds.filter(id => !excludedIds.has(id));
    if (validIds.length === 0) continue;
    if (validIds.every(id => !boundMediaIds.has(id))) {
      const { text, strippedCount } = sanitizePromptTextWithStats(fact.value);
      tracker.record(`evidencePool.factRecords.${fact.field}`, false, strippedCount);
      eligibleFacts.push(freeze({
        factId: fact.factId,
        field: fact.field,
        value: text,
        evidenceMediaIds: validIds,
      }));
    }
  }
  return eligibleFacts;
}

function assessEnrichmentCompleteness(enrichment: CompilerEnrichmentOptions): {
  readonly contextMode: CompilationContextMode;
  readonly conceptOrigin: ConceptOrigin;
  readonly missingEnrichmentFields: readonly string[];
  readonly contextLimitations: readonly string[];
} {
  const missingCore: string[] = [];
  if (!enrichment.themeVisualDna) missingCore.push('themeVisualDna');
  if (!enrichment.resolvedCreativeIntent) missingCore.push('resolvedCreativeIntent');
  if (!enrichment.validatedConcept) missingCore.push('validatedConcept');
  if (!enrichment.selectionTrace) missingCore.push('selectionTrace');
  if (!enrichment.campaignValidation) missingCore.push('campaignValidation');
  if (!enrichment.workerProfile) missingCore.push('workerProfile');

  if (enrichment.requireFullContext && missingCore.length > 0) {
    throw new GenerationError('DESIGN_COMPILER_CONTEXT_INCOMPLETE', false, missingCore);
  }

  const missingAll = [...missingCore, ...(!enrichment.evidencePool ? ['evidencePool'] : [])];
  if (missingCore.length === 0) {
    const limitations = enrichment.evidencePool
      ? []
      : ['Optional ValidatedProductEvidencePool not attached; using validated AvailableReference and CreativeContext inputs.'];
    return {
      contextMode: 'FULL_VALIDATED_CONTEXT',
      conceptOrigin: 'VALIDATED_PLAN_CONCEPT',
      missingEnrichmentFields: missingAll,
      contextLimitations: limitations,
    };
  }

  return {
    contextMode: 'LEGACY_LIMITED_CONTEXT',
    conceptOrigin: enrichment.validatedConcept ? 'VALIDATED_PLAN_CONCEPT' : 'LEGACY_RECONSTRUCTED',
    missingEnrichmentFields: missingAll,
    contextLimitations: [
      'Compiled via legacy compatibility facade without full P01-P03 enrichment.',
      ...(!enrichment.campaignValidation ? ['Full P03 campaign validation was not supplied to the compiler.'] : []),
      ...(!enrichment.validatedConcept ? ['Original P03 CreativeConcept metadata unavailable; defining visual mechanism not fabricated.'] : []),
      ...(!enrichment.selectionTrace ? ['P02 ReferenceSelectionTrace unavailable; using verified CompilerInput bindings only.'] : []),
    ],
  };
}

/**
 * Resolves a typed, validated PromptCompilationContext from canonical CompilerInput
 * plus optional P01/P02/P03 enrichments. Fails closed on stale evidence, failed validation,
 * or missing full-context enrichment when requireFullContext is set.
 */
export function resolvePromptCompilationContext(
  raw: unknown,
  enrichment: CompilerEnrichmentOptions = {},
): PromptCompilationContext {
  const { input, asset } = validateCompilerContractInput(raw);

  if (enrichment.evidencePool?.staleEvidenceRejected) {
    throw new GenerationError('DESIGN_STALE_EVIDENCE');
  }
  if (enrichment.campaignValidation && !enrichment.campaignValidation.valid) {
    throw new GenerationError(
      'DESIGN_CAMPAIGN_VALIDATION_FAILED',
      false,
      enrichment.campaignValidation.hardFailures.map(f => `${f.slotId ?? 'campaign'}:${f.code}`),
    );
  }

  const completeness = assessEnrichmentCompleteness(enrichment);
  const tracker = createSanitizationTracker();
  const themeVisualDna = enrichment.themeVisualDna ?? getThemeVisualDna(input.plan.theme.themeId);
  const boundRoles = new Set(input.bindings.map(b => b.role));
  const resolvedCreativeIntent = enrichment.resolvedCreativeIntent ?? resolveCreativeIntent({
    context: input.context,
    theme: themeVisualDna,
    availableRoles: boundRoles,
    acknowledgedFallbackRoles: asset.effectiveRole === 'alternate-hero' ? ['packaging'] : [],
    evidencePool: enrichment.evidencePool,
    profile: enrichment.workerProfile,
  });
  const validatedConcept = enrichment.validatedConcept
    ?? extractConceptFromAssetSpec(asset, input.plan.theme.themeId);

  const confirmedVisualFacts = input.context.visualFacts.filter(
    fact =>
      ALLOWED_VISUAL_FACT_FIELDS.has(fact.field)
      && (fact.field !== 'packaging' || asset.effectiveRole === 'packaging'),
  );
  const boundMediaIds = new Set(input.bindings.map(b => b.mediaId));
  const unselectedTextualFacts = collectUnselectedTextualFacts(
    enrichment.evidencePool,
    boundMediaIds,
    asset.effectiveRole,
    tracker,
  );

  const maxPromptBytes = enrichment.workerProfile
    ? Math.min(input.limits.maxPromptBytes, enrichment.workerProfile.maxPromptBytes)
    : input.limits.maxPromptBytes;

  const hasDefiningVisualMechanism =
    completeness.conceptOrigin === 'VALIDATED_PLAN_CONCEPT'
    && validatedConcept.visualMechanism.trim().length > 0;

  return freeze({
    compilerVersion: COMPILER_V2_VERSION,
    templateVersion: COMPILER_V2_TEMPLATE_VERSION,
    compilerRevision: COMPILER_V2_REVISION,
    compilerImplementationFingerprint: COMPILER_IMPLEMENTATION_FINGERPRINT,
    contextMode: completeness.contextMode,
    conceptOrigin: completeness.conceptOrigin,
    referenceWordingMode: enrichment.referenceWordingMode ?? 'CONSERVATIVE',
    hasDefiningVisualMechanism,
    missingEnrichmentFields: completeness.missingEnrichmentFields,
    contextLimitations: completeness.contextLimitations,
    input,
    asset,
    themeVisualDna,
    resolvedCreativeIntent,
    validatedConcept,
    bindings: input.bindings,
    selectionTrace: enrichment.selectionTrace ?? null,
    campaignValidation: enrichment.campaignValidation ?? null,
    confirmedVisualFacts,
    unselectedTextualFacts,
    maxPromptBytes,
    maxPromptTokens: input.limits.maxPromptTokens,
    singleReferenceMode: input.bindings.length === 1,
    hasVerifiedPackaging:
      input.bindings.some(b => b.role === 'PACKAGING')
      || Boolean(enrichment.evidencePool?.semanticEvidence.packaging.available),
    hasVerifiedTexture:
      input.bindings.some(b => b.role === 'TEXTURE')
      || Boolean(enrichment.evidencePool?.semanticEvidence.texture.available),
    hasHumanScale:
      input.bindings.some(b => b.role === 'HUMAN_SCALE')
      || Boolean(enrichment.evidencePool?.semanticEvidence.humanScale.available),
    sanitizationTracker: tracker,
  });
}
