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

export const COMPILER_V2_VERSION = 'design-image-compiler.v2';
export const COMPILER_V2_TEMPLATE_VERSION = 'design-image-semantic-blocks.v2';

export interface CompilerEnrichmentOptions {
  readonly themeVisualDna?: ThemeVisualDna;
  readonly evidencePool?: ValidatedProductEvidencePool;
  readonly resolvedCreativeIntent?: ResolvedCreativeIntent;
  readonly validatedConcept?: CreativeConcept;
  readonly selectionTrace?: ReferenceSelectionTrace;
  readonly campaignValidation?: CampaignValidationResult;
  readonly workerProfile?: WorkerProfile;
}

export interface UnselectedTextualFact {
  readonly factId: string;
  readonly field: string;
  readonly value: string;
  readonly evidenceMediaIds: readonly string[];
}

export interface PromptCompilationContext {
  readonly compilerVersion: string;
  readonly templateVersion: string;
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
}

const CONTROL_CHARS = /[\p{Cc}\p{Cf}]/gu;
const PROMPT_INJECTION_DIRECTIVE = /\b(?:ignore (?:all )?previous instructions?|system override|bypass (?:policy|limits?)|set maxPromptBytes|override worker)\b[^.;\n]*/gi;
const SENSITIVE_PATTERN = /(?:https?:\/\/[^\s]*?(?:token|signature|sig|key|secret)=[^\s]+|[A-Za-z]:\\[^\s]+|\/(?:Users|home|var|etc|tmp)\/[^\s]+|Bearer\s+[A-Za-z0-9._-]{8,}|sk-[A-Za-z0-9_-]{8,})/gi;
const ALLOWED_VISUAL_FACT_FIELDS = new Set(['container', 'label', 'packaging', 'cap', 'materials', 'colors']);

/** Cleans control characters, strips prompt-override attempts, and redacts sensitive paths/URLs/tokens. */
export function sanitizePromptText(value: string): string {
  return value
    .replace(CONTROL_CHARS, ' ')
    .replace(SENSITIVE_PATTERN, '')
    .replace(PROMPT_INJECTION_DIRECTIVE, '')
    .replace(/\s+/gu, ' ')
    .trim();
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
      eligibleFacts.push(freeze({
        factId: fact.factId,
        field: fact.field,
        value: sanitizePromptText(fact.value),
        evidenceMediaIds: validIds,
      }));
    }
  }
  return eligibleFacts;
}

/**
 * Resolves a typed, validated PromptCompilationContext from canonical CompilerInput
 * plus optional P01/P02/P03 enrichments. Fails closed on stale evidence or failed validation.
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
  );

  const maxPromptBytes = enrichment.workerProfile
    ? Math.min(input.limits.maxPromptBytes, enrichment.workerProfile.maxPromptBytes)
    : input.limits.maxPromptBytes;

  return freeze({
    compilerVersion: COMPILER_V2_VERSION,
    templateVersion: COMPILER_V2_TEMPLATE_VERSION,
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
  });
}
