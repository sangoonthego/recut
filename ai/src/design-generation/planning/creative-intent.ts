import { freeze } from '../../generation-preparation/generation-spec';
import type { WorkerProfile } from '../contract';
import type { ValidatedProductEvidencePool } from '../evidence/evidence-pool';
import type { ThemeVisualDna } from '../theme-dna';
import type { CreativeContext, RequestedRole } from './adaptive-role-policy';
import type { ReferenceEvidenceAssessment, ReferenceRole } from './reference-evidence';

export type VisualMechanismId =
  | 'architectural-presentation'
  | 'material-contrast'
  | 'optical-refraction'
  | 'controlled-reflection'
  | 'botanical-context'
  | 'macro-detail'
  | 'daily-use-environment'
  | 'negative-space-composition'
  | 'geometric-layering'
  | 'abstract-decorative-materials';

export interface UserCreativePreferences {
  readonly creativeRequirements?: readonly string[];
  readonly explicitRestrictions?: readonly string[];
  readonly intentionalConsistency?: boolean;
  readonly consistentEnvironmentCue?: string;
  readonly preferredMechanisms?: readonly VisualMechanismId[];
  readonly allowMultipleProductInstances?: boolean;
}

export interface IntentConflict {
  readonly code:
    | 'RESTRICTION_CONFLICTS_WITH_REQUIREMENT'
    | 'REQUIREMENT_UNSUPPORTED_BY_EVIDENCE'
    | 'STALE_EVIDENCE_ACTIVE';
  readonly severity: 'HARD' | 'WARNING';
  readonly message: string;
}

export interface ResolvedCreativeIntent {
  readonly hardUserRequirements: {
    readonly requestedRoles: readonly RequestedRole[];
    readonly acknowledgedFallbackRoles: readonly RequestedRole[];
    readonly explicitRestrictions: readonly string[];
    readonly intentionalConsistency: boolean;
    readonly consistentEnvironmentCue: string | null;
    readonly allowMultipleProductInstances: boolean;
  };
  readonly userPreferences: {
    readonly platform: string;
    readonly objective: string;
    readonly locale: string;
    readonly creativeRequirements: readonly string[];
    readonly preferredMechanisms: readonly VisualMechanismId[];
    readonly productBenefits: readonly string[];
    readonly productUseCases: readonly string[];
  };
  readonly evidenceConstraints: {
    readonly singleReferenceOnly: boolean;
    readonly hasPackagingEvidence: boolean;
    readonly packagingInsidePrimaryOnly: boolean;
    readonly hasTextureEvidence: boolean;
    readonly textureInsidePrimaryOnly: boolean;
    readonly hasHumanScaleEvidence: boolean;
    readonly hasAlternateView: boolean;
    readonly hasApplicatorDetail: boolean;
    readonly staleEvidenceRejected: boolean;
    readonly maxWorkerReferences: number;
    readonly maxPromptBytes: number;
  };
  readonly themeCohesion: {
    readonly themeId: ThemeVisualDna['themeId'];
    readonly mood: string;
    readonly productPrecedenceRule: string;
    readonly materialPreferences: readonly string[];
    readonly lightingCharacter: string;
  };
  readonly creativeDegreesOfFreedom: {
    readonly allowVaryingEnvironment: boolean;
    readonly allowVaryingComposition: boolean;
    readonly allowVaryingShotScale: boolean;
    readonly allowVaryingVisualMechanism: boolean;
    readonly allowHumanInteraction: boolean;
    readonly allowWaterOrLiquidAccents: boolean;
    readonly allowBotanicalAccents: boolean;
  };
  readonly conflicts: readonly IntentConflict[];
  readonly advisories: readonly string[];
}

export interface ResolveCreativeIntentInput {
  readonly context: CreativeContext;
  readonly theme: ThemeVisualDna;
  readonly availableRoles: ReadonlySet<ReferenceRole>;
  readonly acknowledgedFallbackRoles: readonly RequestedRole[];
  readonly evidence?: ReferenceEvidenceAssessment;
  readonly evidencePool?: ValidatedProductEvidencePool;
  readonly profile?: WorkerProfile;
  readonly userIntent?: UserCreativePreferences;
}

const NO_HANDS_PATTERN = /\b(?:no hands?|hand[- ]free|without hands?|no people|no human)\b/i;
const REQUIRE_HANDS_PATTERN = /\b(?:held in hand|human hand|model holding|person holding|hand interaction)\b/i;
const NO_WATER_PATTERN = /\b(?:no water|no liquid|no droplets?|dry only|no splash)\b/i;
const NO_BOTANICAL_PATTERN = /\b(?:no botanicals?|no foliage|no leaves|no plants?|no flowers?)\b/i;
const REQUIRE_PACKAGING_PATTERN = /\b(?:retail box|outer carton|packaging box)\b/i;
const REQUIRE_TEXTURE_PATTERN = /\b(?:formula swatch|cream smear|serum swipe|texture swatch)\b/i;

function normalizeStrings(values: readonly string[] | undefined): readonly string[] {
  return [...new Set((values ?? []).map(v => v.replace(/\s+/gu, ' ').trim()).filter(Boolean))];
}

function resolveEvidenceConstraints(input: ResolveCreativeIntentInput): ResolvedCreativeIntent['evidenceConstraints'] {
  const { availableRoles, evidence, evidencePool, profile } = input;
  const hasPackaging = evidencePool
    ? evidencePool.semanticEvidence.packaging.available
    : evidence
      ? evidence.packagingEvidence.available
      : availableRoles.has('PACKAGING');
  const hasTexture = evidencePool
    ? evidencePool.semanticEvidence.texture.available
    : evidence
      ? evidence.textureEvidence.available
      : availableRoles.has('TEXTURE');
  const hasHumanScale = evidencePool
    ? evidencePool.semanticEvidence.humanScale.available
    : evidence
      ? evidence.humanScaleEvidence.available
      : availableRoles.has('HUMAN_SCALE');
  const hasAlternate = evidencePool
    ? evidencePool.semanticEvidence.alternateView.available
    : evidence
      ? evidence.viewCoverage.hasAlternateView
      : availableRoles.has('ALTERNATE');
  const hasApplicator = evidencePool
    ? evidencePool.semanticEvidence.applicatorDetail.available
    : availableRoles.has('APPLICATOR');
  const singleReferenceOnly = evidencePool
    ? evidencePool.usableIdentityMediaIds.length <= 1
    : evidence
      ? evidence.viewCoverage.bindableReferenceCount <= 1
      : !hasAlternate;

  return freeze({
    singleReferenceOnly,
    hasPackagingEvidence: hasPackaging,
    packagingInsidePrimaryOnly: Boolean(
      evidence?.packagingEvidence.insidePrimary && !evidence.packagingEvidence.hasSeparateFrontReference,
    ),
    hasTextureEvidence: hasTexture,
    textureInsidePrimaryOnly: Boolean(
      evidence?.textureEvidence.insidePrimary && !evidence.textureEvidence.hasSeparateFrontReference,
    ),
    hasHumanScaleEvidence: hasHumanScale,
    hasAlternateView: hasAlternate,
    hasApplicatorDetail: hasApplicator,
    staleEvidenceRejected: Boolean(evidencePool?.staleEvidenceRejected),
    maxWorkerReferences: profile?.maxReferences ?? 2,
    maxPromptBytes: profile?.maxPromptBytes ?? 2800,
  });
}

function detectIntentConflicts(
  requirements: readonly string[],
  restrictions: readonly string[],
  evidence: ResolvedCreativeIntent['evidenceConstraints'],
): { readonly conflicts: readonly IntentConflict[]; readonly advisories: readonly string[] } {
  const conflicts: IntentConflict[] = [];
  const advisories: string[] = [];
  const reqText = requirements.join(' ; ');
  const resText = restrictions.join(' ; ');

  if (evidence.staleEvidenceRejected) {
    conflicts.push(freeze({
      code: 'STALE_EVIDENCE_ACTIVE',
      severity: 'HARD',
      message: 'Stale external visual observations were rejected; planning cannot rely on obsolete evidence.',
    }));
  }
  if (NO_HANDS_PATTERN.test(resText) && REQUIRE_HANDS_PATTERN.test(reqText)) {
    conflicts.push(freeze({
      code: 'RESTRICTION_CONFLICTS_WITH_REQUIREMENT',
      severity: 'HARD',
      message: 'User creative requirements request human hand interaction while explicit restrictions forbid hands.',
    }));
  }
  if (REQUIRE_HANDS_PATTERN.test(reqText) && !evidence.hasHumanScaleEvidence) {
    conflicts.push(freeze({
      code: 'REQUIREMENT_UNSUPPORTED_BY_EVIDENCE',
      severity: 'WARNING',
      message: 'Human hand interaction requested without verified human-scale evidence; hand-free framing preserved.',
    }));
  }
  if (REQUIRE_PACKAGING_PATTERN.test(reqText) && !evidence.hasPackagingEvidence) {
    advisories.push('Packaging depiction requested in creative notes without verified packaging evidence; carton will not be invented.');
  }
  if (REQUIRE_TEXTURE_PATTERN.test(reqText) && !evidence.hasTextureEvidence) {
    advisories.push('Formula texture swatch requested without verified texture evidence; formula swatch will not be invented.');
  }
  return { conflicts, advisories };
}

/**
 * Resolves explicit user requirements, textual product context, P02 evidence constraints,
 * and P01 ThemeVisualDna into one deterministic, inspectable Creative Intent boundary.
 */
export function resolveCreativeIntent(input: ResolveCreativeIntentInput): ResolvedCreativeIntent {
  const poolRestrictions = input.evidencePool?.coverageLedger.textual.explicitRestrictions ?? [];
  const explicitRestrictions = normalizeStrings([
    ...poolRestrictions,
    ...(input.userIntent?.explicitRestrictions ?? []),
  ]);
  const creativeRequirements = normalizeStrings(input.userIntent?.creativeRequirements);
  const intentionalConsistency = Boolean(input.userIntent?.intentionalConsistency);
  const consistentEnvironmentCue = input.userIntent?.consistentEnvironmentCue?.trim() || null;
  const evidenceConstraints = resolveEvidenceConstraints(input);
  const { conflicts, advisories } = detectIntentConflicts(
    creativeRequirements,
    explicitRestrictions,
    evidenceConstraints,
  );

  const resText = explicitRestrictions.join(' ; ');
  const allowHumanInteraction = evidenceConstraints.hasHumanScaleEvidence && !NO_HANDS_PATTERN.test(resText);
  const allowWaterOrLiquidAccents = !NO_WATER_PATTERN.test(resText);
  const allowBotanicalAccents = !NO_BOTANICAL_PATTERN.test(resText);

  return freeze({
    hardUserRequirements: {
      requestedRoles: [...input.context.settings.requestedRoles],
      acknowledgedFallbackRoles: [...input.acknowledgedFallbackRoles],
      explicitRestrictions,
      intentionalConsistency,
      consistentEnvironmentCue,
      allowMultipleProductInstances: Boolean(input.userIntent?.allowMultipleProductInstances),
    },
    userPreferences: {
      platform: input.context.settings.platform,
      objective: input.context.settings.objective,
      locale: input.context.settings.locale,
      creativeRequirements,
      preferredMechanisms: [...(input.userIntent?.preferredMechanisms ?? [])],
      productBenefits: normalizeStrings(input.context.profile.facts.benefits),
      productUseCases: normalizeStrings(input.context.profile.facts.useCases),
    },
    evidenceConstraints,
    themeCohesion: {
      themeId: input.theme.themeId,
      mood: input.theme.mood,
      productPrecedenceRule: input.theme.colorHarmony.productPrecedence,
      materialPreferences: [...input.theme.materialPreferences],
      lightingCharacter: input.theme.lightingCharacter,
    },
    creativeDegreesOfFreedom: {
      allowVaryingEnvironment: !intentionalConsistency,
      allowVaryingComposition: !intentionalConsistency,
      allowVaryingShotScale: true,
      allowVaryingVisualMechanism: !intentionalConsistency,
      allowHumanInteraction,
      allowWaterOrLiquidAccents,
      allowBotanicalAccents,
    },
    conflicts,
    advisories,
  });
}
