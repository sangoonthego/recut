import type { components } from '../../../contracts/generated/internal-ai-design-generation-ai-v1';
import type { components as publicTypes } from '../../../contracts/generated/public';
import { freeze, GenerationError } from '../generation-preparation/generation-spec';
import {
  designDigest,
  validateDesign,
  type AssetSpec,
  type ReferenceMetadata,
  type WorkerProfile,
} from './contract';
import type { AvailableReference } from './references';
import {
  getBaselineThemeProfile,
  type BaselineThemeProfile,
  type EffectiveRole,
} from './baseline-themes';

export type CreativeContext = components['schemas']['CreativeContext'];
export type CampaignPlan = components['schemas']['CampaignPlan'];
export type CampaignPlannerResult = components['schemas']['CampaignPlannerResult'];
export type InvocationEvidence = components['schemas']['InvocationEvidence'];
export type RequestedRole = components['schemas']['DesignWireRequestedRole'];
export type ReferenceRole = ReferenceMetadata['roles'][number];
export type DesignWireEligibility = publicTypes['schemas']['DesignWireEligibility'];
export type DesignWireRoleAssignment = publicTypes['schemas']['DesignWireRoleAssignment'];
export type DesignWireEligibilityReason = publicTypes['schemas']['DesignWireEligibilityReason'];

const VALID_REQUESTED_ROLES = new Set<RequestedRole>([
  'hero',
  'packaging',
  'lifestyle',
  'artistic',
  'texture',
]);

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/;

const CONTAINER_KEYWORDS: readonly { readonly pattern: RegExp; readonly noun: string }[] = [
  { pattern: /\bcompact\b/i, noun: 'cosmetic compact' },
  { pattern: /\bpalette\b/i, noun: 'cosmetic palette' },
  { pattern: /\bjar\b/i, noun: 'jar' },
  { pattern: /\btube\b/i, noun: 'tube' },
  { pattern: /\bbottle\b/i, noun: 'bottle' },
  { pattern: /\bstick\b/i, noun: 'stick' },
  { pattern: /\bpump\b/i, noun: 'pump container' },
  { pattern: /\b(?:spray|mist)\b/i, noun: 'spray bottle' },
  { pattern: /\b(?:pouch|sachet)\b/i, noun: 'pouch' },
  { pattern: /\b(?:tin|pot)\b/i, noun: 'pot' },
  { pattern: /\b(?:vial|ampoule)\b/i, noun: 'ampoule' },
  { pattern: /\bcontainer\b/i, noun: 'container' },
];

const PRODUCT_FORM_KEYWORDS: readonly { readonly pattern: RegExp; readonly noun: string }[] = [
  { pattern: /\bserum\b/i, noun: 'serum' },
  { pattern: /\bmoisturizer\b/i, noun: 'moisturizer' },
  { pattern: /\bcleanser\b/i, noun: 'cleanser' },
  { pattern: /\bsunscreen\b/i, noun: 'sunscreen' },
  { pattern: /\bcream\b/i, noun: 'cream' },
  { pattern: /\blotion\b/i, noun: 'lotion' },
  { pattern: /\btoner\b/i, noun: 'toner' },
  { pattern: /\bessence\b/i, noun: 'essence' },
  { pattern: /\bbalm\b/i, noun: 'balm' },
  { pattern: /\bmask\b/i, noun: 'mask' },
  { pattern: /\boil\b/i, noun: 'oil' },
  { pattern: /\bgel\b/i, noun: 'gel' },
  { pattern: /\bfoundation\b/i, noun: 'foundation' },
  { pattern: /\bconcealer\b/i, noun: 'concealer' },
  { pattern: /\bpowder\b/i, noun: 'powder' },
  { pattern: /\bblush\b/i, noun: 'blush' },
  { pattern: /\blipstick\b/i, noun: 'lipstick' },
];

export interface BaselineEligibilityInput {
  requestedRoles: readonly RequestedRole[];
  references: readonly AvailableReference[];
  primaryMediaId: string;
  profile: WorkerProfile;
  requestedSize?: { width: number; height: number };
}

export interface BaselineEligibilityResult {
  readonly eligibility: DesignWireEligibility;
  readonly primaryMediaId: string | null;
  readonly usableReferenceCount: number;
  readonly availableRoles: readonly ReferenceRole[];
  readonly hasIneligible: boolean;
  readonly requiredFallbackRoles: readonly RequestedRole[];
  readonly allEligibleOrFallback: boolean;
}

export interface BaselineCampaignPlanInput {
  context: CreativeContext;
  eligibility: BaselineEligibilityResult | DesignWireEligibility;
  acknowledgedFallbackRoles: readonly RequestedRole[];
  availableRoles?: readonly ReferenceRole[];
  executionId?: string;
  startedAt?: string;
}

const cleanText = (value: string) =>
  value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ').trim();

function validateAvailableReferences(references: readonly AvailableReference[]): void {
  if (!Array.isArray(references)) {
    throw new GenerationError('DESIGN_REFERENCE_INTEGRITY');
  }
  const referenceIds = new Set<string>();
  const derivativeIds = new Set<string>();
  for (const reference of references) {
    if (!reference || typeof reference !== 'object') {
      throw new GenerationError('DESIGN_REFERENCE_INTEGRITY');
    }
    const meta = validateDesign<ReferenceMetadata>('ReferenceMetadata', reference.metadata);
    if (
      meta.sha256 !== reference.derivativeSha256
      || referenceIds.has(meta.mediaId)
      || derivativeIds.has(reference.derivativeAssetId)
      || !ID_PATTERN.test(reference.derivativeAssetId)
      || !Number.isSafeInteger(reference.sizeBytes)
      || reference.sizeBytes < 1
    ) {
      throw new GenerationError('DESIGN_REFERENCE_INTEGRITY');
    }
    referenceIds.add(meta.mediaId);
    derivativeIds.add(reference.derivativeAssetId);
  }
}

function validateRequestedRoles(roles: readonly RequestedRole[]): readonly RequestedRole[] {
  if (
    !Array.isArray(roles)
    || roles.length < 1
    || roles.length > 5
    || new Set(roles).size !== roles.length
    || roles.some(role => !VALID_REQUESTED_ROLES.has(role))
  ) {
    throw new GenerationError('DESIGN_ROLES_INVALID');
  }
  return roles;
}

function isUsableMatch(reference: AvailableReference, byteLimit: number): boolean {
  return (
    reference.metadata.identityMatch === 'MATCH'
    && reference.metadata.quality !== 'UNUSABLE'
    && reference.sizeBytes <= byteLimit
  );
}

function rankUsableReferences(
  references: readonly AvailableReference[],
  primaryMediaId: string,
  maxReferenceBytes: number,
): AvailableReference[] {
  const usable = references.filter(reference => isUsableMatch(reference, maxReferenceBytes));
  const primaryRank = ({ metadata }: AvailableReference) =>
    metadata.mediaId === primaryMediaId ? -1 : metadata.roles.includes('FRONT') ? 0 : 1;
  return usable.sort(
    (a, b) =>
      primaryRank(a) - primaryRank(b)
      || Number(b.metadata.quality === 'USABLE') - Number(a.metadata.quality === 'USABLE')
      || (a.metadata.mediaId < b.metadata.mediaId ? -1 : 1),
  );
}

function ineligibleAll(
  requestedRoles: readonly RequestedRole[],
  reason: DesignWireEligibilityReason,
): BaselineEligibilityResult {
  const assignments: DesignWireRoleAssignment[] = requestedRoles.map(requestedRole => ({
    requestedRole,
    effectiveRole: null,
    status: 'INELIGIBLE',
    reason,
  }));
  return freeze({
    eligibility: { digest: designDigest(assignments), assignments },
    primaryMediaId: null,
    usableReferenceCount: 0,
    availableRoles: [],
    hasIneligible: true,
    requiredFallbackRoles: [],
    allEligibleOrFallback: false,
  });
}

/**
 * Evaluates role eligibility, fallback requirements, and Worker limits against validated
 * ReferenceMetadata and WorkerProfile without inventing reference roles or identity matches.
 */
export function evaluateBaselineEligibility(input: BaselineEligibilityInput): BaselineEligibilityResult {
  const requestedRoles = validateRequestedRoles(input.requestedRoles);
  const profile = validateDesign<WorkerProfile>('Profile', input.profile, 'worker');
  validateAvailableReferences(input.references);
  if (typeof input.primaryMediaId !== 'string' || !ID_PATTERN.test(input.primaryMediaId)) {
    throw new GenerationError('DESIGN_REFERENCE_INTEGRITY');
  }

  const sizeSupported = input.requestedSize
    ? profile.sizes.some(
        size => size.width === input.requestedSize!.width && size.height === input.requestedSize!.height,
      )
    : profile.sizes.length > 0;
  if (!sizeSupported || profile.maxReferences < 1 || profile.maxPromptBytes < 1) {
    return ineligibleAll(requestedRoles, 'WORKER_CAPABILITY');
  }

  const anyIdentityMatchIgnoringSize = input.references.some(reference => isUsableMatch(reference, Infinity));
  const usable = rankUsableReferences(input.references, input.primaryMediaId, profile.maxReferenceBytes);
  const primary = usable[0];

  if (!primary) {
    return ineligibleAll(
      requestedRoles,
      anyIdentityMatchIgnoringSize ? 'WORKER_CAPABILITY' : 'NO_IDENTITY_REFERENCE',
    );
  }
  if (primary.sizeBytes > profile.maxTotalReferenceBytes) {
    return ineligibleAll(requestedRoles, 'WORKER_CAPABILITY');
  }

  const extras = usable.filter(
    reference =>
      reference.derivativeSha256 !== primary.derivativeSha256
      && profile.maxReferences > 1
      && primary.sizeBytes + reference.sizeBytes <= profile.maxTotalReferenceBytes,
  );

  const canBindRole = (role: ReferenceRole): boolean =>
    primary.metadata.roles.includes(role)
    || extras.some(
      extra => extra.metadata.roles.includes(role) && (role !== 'UNCLASSIFIED'),
    );

  const hasUnboundedRole = (role: ReferenceRole): boolean =>
    input.references.some(
      reference => isUsableMatch(reference, Infinity) && reference.metadata.roles.includes(role),
    );

  const availableRoleSet = new Set<ReferenceRole>(primary.metadata.roles);
  for (const extra of extras) {
    for (const role of extra.metadata.roles) {
      if (role !== 'UNCLASSIFIED') {
        availableRoleSet.add(role);
      }
    }
  }
  const availableRoles = [...availableRoleSet].sort();

  const assignments: DesignWireRoleAssignment[] = requestedRoles.map(requestedRole => {
    if (requestedRole === 'hero' || requestedRole === 'lifestyle' || requestedRole === 'artistic') {
      return {
        requestedRole,
        effectiveRole: requestedRole,
        status: 'ELIGIBLE',
      };
    }
    if (requestedRole === 'packaging') {
      if (canBindRole('PACKAGING')) {
        return {
          requestedRole: 'packaging',
          effectiveRole: 'packaging',
          status: 'ELIGIBLE',
        };
      }
      if (hasUnboundedRole('PACKAGING')) {
        return {
          requestedRole: 'packaging',
          effectiveRole: null,
          status: 'INELIGIBLE',
          reason: 'WORKER_CAPABILITY',
        };
      }
      return {
        requestedRole: 'packaging',
        effectiveRole: 'alternate-hero',
        status: 'FALLBACK',
        reason: 'MISSING_PACKAGING',
      };
    }
    // texture: verified TEXTURE reference is mandatory; no fallback in MVP.
    if (canBindRole('TEXTURE')) {
      return {
        requestedRole: 'texture',
        effectiveRole: 'texture',
        status: 'ELIGIBLE',
      };
    }
    return {
      requestedRole: 'texture',
      effectiveRole: null,
      status: 'INELIGIBLE',
      reason: hasUnboundedRole('TEXTURE') ? 'WORKER_CAPABILITY' : 'MISSING_TEXTURE',
    };
  });

  const requiredFallbackRoles = assignments
    .filter((entry): entry is Extract<DesignWireRoleAssignment, { status: 'FALLBACK' }> => entry.status === 'FALLBACK')
    .map(entry => entry.requestedRole);
  const hasIneligible = assignments.some(entry => entry.status === 'INELIGIBLE');

  return freeze({
    eligibility: {
      digest: designDigest(assignments),
      assignments,
    },
    primaryMediaId: primary.metadata.mediaId,
    usableReferenceCount: usable.length,
    availableRoles,
    hasIneligible,
    requiredFallbackRoles,
    allEligibleOrFallback: !hasIneligible,
  });
}

function deriveProductSubject(context: CreativeContext): {
  readonly objectNoun: string;
  readonly displaySubject: string;
} {
  const containerFact = context.visualFacts.find(fact => fact.field === 'container');
  if (containerFact) {
    const confirmed = cleanText(containerFact.value).slice(0, 60);
    if (confirmed.length > 0) {
      return {
        objectNoun: confirmed,
        displaySubject: confirmed,
      };
    }
  }

  const sourceText = cleanText(
    [context.profile.facts.productType ?? '', context.profile.facts.name].filter(Boolean).join(' '),
  );
  const containerMatch = CONTAINER_KEYWORDS.find(item => item.pattern.test(sourceText));
  const formMatch = PRODUCT_FORM_KEYWORDS.find(item => item.pattern.test(sourceText));

  if (containerMatch) {
    if (
      formMatch
      && !containerMatch.noun.toLowerCase().includes(formMatch.noun.toLowerCase())
      && !containerMatch.noun.includes(' ')
    ) {
      const combined = `${formMatch.noun} ${containerMatch.noun}`;
      return { objectNoun: combined, displaySubject: combined };
    }
    return { objectNoun: containerMatch.noun, displaySubject: containerMatch.noun };
  }

  const generic = context.profile.facts.category === 'Cosmetics' ? 'cosmetic product' : 'skincare product';
  return { objectNoun: generic, displaySubject: generic };
}

function buildAssetSpec(options: {
  requestedRole: RequestedRole;
  effectiveRole: EffectiveRole;
  subject: { readonly objectNoun: string; readonly displaySubject: string };
  theme: BaselineThemeProfile;
  availableRoles: ReadonlySet<ReferenceRole>;
}): AssetSpec {
  const { requestedRole, effectiveRole, subject, theme, availableRoles } = options;
  const baseRequired: ReferenceRole[] = availableRoles.has('FRONT') ? ['FRONT'] : [];
  const hasHumanScale = availableRoles.has('HUMAN_SCALE');

  switch (effectiveRole) {
    case 'hero':
      return {
        slotId: requestedRole,
        requestedRole,
        effectiveRole,
        scene: `Place one ${subject.displaySubject} upright as the primary hero on a ${theme.surface}.`,
        framing: 'Centered eye-level studio framing with clean editorial breathing room',
        lighting: theme.roleLighting.hero,
        requiredObjects: [{ name: subject.objectNoun, count: 1 }],
        props: [...theme.defaultProps],
        preferredReferences: ['FRONT', 'ALTERNATE'],
        requiredReferences: baseRequired,
      };

    case 'packaging':
      return {
        slotId: requestedRole,
        requestedRole,
        effectiveRole,
        scene: `Stage one ${subject.displaySubject} beside its verified packaging on a ${theme.surface}.`,
        framing: 'Balanced three-quarter studio composition keeping both product and packaging fully legible',
        lighting: theme.roleLighting.packaging,
        requiredObjects: [
          { name: subject.objectNoun, count: 1 },
          { name: 'product packaging', count: 1 },
        ],
        props: [],
        preferredReferences: ['PACKAGING', 'FRONT'],
        requiredReferences: availableRoles.has('FRONT') ? ['FRONT', 'PACKAGING'] : ['PACKAGING'],
      };

    case 'alternate-hero':
      return {
        slotId: requestedRole,
        requestedRole,
        effectiveRole,
        scene: `Present one ${subject.displaySubject} from an alternate editorial angle on a ${theme.surface} without added retail packaging.`,
        framing: 'Three-quarter angled hero framing with generous negative space and crisp silhouette',
        lighting: theme.roleLighting['alternate-hero'],
        requiredObjects: [{ name: subject.objectNoun, count: 1 }],
        props: [...theme.defaultProps],
        preferredReferences: ['FRONT', 'ALTERNATE'],
        requiredReferences: baseRequired,
      };

    case 'lifestyle':
      return {
        slotId: requestedRole,
        requestedRole,
        effectiveRole,
        scene: hasHumanScale
          ? `Photograph one ${subject.displaySubject} in a realistic scale-accurate daily routine setting on a ${theme.surface}.`
          : `Photograph one ${subject.displaySubject} in a calm, hand-free daily vanity setting on a ${theme.surface} with no hands or people.`,
        framing: hasHumanScale
          ? 'Natural lifestyle close-up preserving true product proportions and label clarity'
          : 'Medium hand-free lifestyle tabletop view with calm environmental depth',
        lighting: theme.roleLighting.lifestyle,
        requiredObjects: [{ name: subject.objectNoun, count: 1 }],
        props: [...theme.defaultProps],
        preferredReferences: hasHumanScale ? ['HUMAN_SCALE', 'ALTERNATE'] : ['ALTERNATE'],
        requiredReferences: baseRequired,
      };

    case 'artistic':
      return {
        slotId: requestedRole,
        requestedRole,
        effectiveRole,
        scene: `Compose one ${subject.displaySubject} framed by ${theme.artisticBackdrop} on a ${theme.surface}.`,
        framing: 'Off-center artistic editorial composition emphasizing form, shadow, and material contrast',
        lighting: theme.roleLighting.artistic,
        requiredObjects: [{ name: subject.objectNoun, count: 1 }],
        props: [],
        preferredReferences: ['ALTERNATE', 'FRONT'],
        requiredReferences: baseRequired,
      };

    case 'texture':
      return {
        slotId: requestedRole,
        requestedRole,
        effectiveRole,
        scene: `Photograph one ${subject.displaySubject} beside one verified formula texture swatch on a ${theme.textureSurface}.`,
        framing: 'Oblique macro close-up showing both product identity and authentic swatch texture',
        lighting: theme.roleLighting.texture,
        requiredObjects: [
          { name: subject.objectNoun, count: 1 },
          { name: 'formula texture swatch', count: 1 },
        ],
        props: [],
        preferredReferences: ['TEXTURE', 'FRONT'],
        requiredReferences: availableRoles.has('FRONT') ? ['FRONT', 'TEXTURE'] : ['TEXTURE'],
      };
  }
}

function unwrapEligibility(
  input: BaselineEligibilityResult | DesignWireEligibility,
): { readonly eligibility: DesignWireEligibility; readonly availableRoles?: readonly ReferenceRole[] } {
  if ('eligibility' in input) {
    return { eligibility: input.eligibility, availableRoles: input.availableRoles };
  }
  return { eligibility: input };
}

/**
 * Deterministically builds a schema-valid CampaignPlan and honest baseline InvocationEvidence
 * interchangeable with a future LLM Campaign Planner output.
 */
export function buildBaselineCampaignPlan(input: BaselineCampaignPlanInput): CampaignPlannerResult {
  const context = validateDesign<CreativeContext>('CreativeContext', input.context);
  const theme = getBaselineThemeProfile(context.settings.themeId);
  const { eligibility, availableRoles: fromResult } = unwrapEligibility(input.eligibility);

  if (
    !eligibility
    || !Array.isArray(eligibility.assignments)
    || eligibility.digest !== designDigest(eligibility.assignments)
  ) {
    throw new GenerationError('DESIGN_ELIGIBILITY_DIGEST_MISMATCH');
  }

  const requested = context.settings.requestedRoles;
  if (
    eligibility.assignments.length !== requested.length
    || eligibility.assignments.some((entry, index) => entry.requestedRole !== requested[index])
  ) {
    throw new GenerationError('DESIGN_ELIGIBILITY_MISMATCH');
  }

  const ineligible = eligibility.assignments.filter(entry => entry.status === 'INELIGIBLE');
  if (ineligible.length > 0) {
    throw new GenerationError(
      'DESIGN_ROLE_INELIGIBLE',
      false,
      ineligible.map(entry => `${entry.requestedRole}:${entry.reason}`),
    );
  }

  const acknowledged = new Set<RequestedRole>(input.acknowledgedFallbackRoles);
  const fallbackRoles = new Set<RequestedRole>();
  for (const assignment of eligibility.assignments) {
    if (assignment.status === 'FALLBACK') {
      fallbackRoles.add(assignment.requestedRole);
      if (!acknowledged.has(assignment.requestedRole)) {
        throw new GenerationError('DESIGN_FALLBACK_NOT_ACKNOWLEDGED', false, [assignment.requestedRole]);
      }
    }
  }
  for (const ack of acknowledged) {
    if (!fallbackRoles.has(ack)) {
      throw new GenerationError('DESIGN_FALLBACK_NOT_ELIGIBLE', false, [ack]);
    }
  }

  const roleSet = new Set<ReferenceRole>(input.availableRoles ?? fromResult ?? ['FRONT']);
  const subject = deriveProductSubject(context);
  const brand = cleanText(context.profile.facts.brand);
  const name = cleanText(context.profile.facts.name);

  const assets: AssetSpec[] = eligibility.assignments.map(assignment => {
    if (assignment.effectiveRole === null) {
      throw new GenerationError('DESIGN_ROLE_INELIGIBLE', false, [assignment.requestedRole]);
    }
    return buildAssetSpec({
      requestedRole: assignment.requestedRole,
      effectiveRole: assignment.effectiveRole,
      subject,
      theme,
      availableRoles: roleSet,
    });
  });

  const concept = cleanText(
    `${theme.conceptLead} for ${brand} ${name}, preserving authentic product appearance across ${assets.length} distinct campaign ${assets.length === 1 ? 'shot' : 'shots'}.`,
  ).slice(0, 600);

  const plan = validateDesign<CampaignPlan>('CampaignPlan', {
    generationId: context.generationId,
    concept,
    theme: structuredClone(theme.spec),
    assets,
  });

  const inputDigest = designDigest({
    generationId: context.generationId,
    snapshotDigest: context.snapshotDigest,
    themeId: context.settings.themeId,
    eligibilityDigest: eligibility.digest,
    acknowledgedFallbackRoles: [...acknowledged].sort(),
    availableRoles: [...roleSet].sort(),
  });
  const outputDigest = designDigest(plan);
  const executionId = input.executionId ?? `baseline-plan-${inputDigest.slice(0, 24)}`;
  const startedAt = input.startedAt ?? context.profile.confirmedAt ?? context.profile.provenance.createdAt;

  const provenance = validateDesign<InvocationEvidence>('InvocationEvidence', {
    executionId,
    provider: 'baseline',
    model: 'deterministic-six-theme-planner',
    modelRevision: 'baseline-planner.v1',
    adapterVersion: 'design-baseline-planner.v1',
    templateVersion: 'design-six-theme-templates.v1',
    inputDigest,
    outputDigest,
    startedAt,
    latencyMs: 0,
    simulated: true,
    configurationVersion: 'design-baseline-planner.v1',
  });

  return freeze(
    validateDesign<CampaignPlannerResult>('CampaignPlannerResult', structuredClone({ plan, provenance })),
  );
}
