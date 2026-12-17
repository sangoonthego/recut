import type { CampaignRequestedRole, CampaignThemeId } from '../campaign/asset-state';
import { DesignCampaignError } from '../campaign/campaign-errors';
import { sha256Hex } from '../media';

export const DESIGN_DRAFT_SCHEMA_VERSION = 1 as const;

export type DesignDraftStateKind = 'DRAFT' | 'READY';

export interface DesignDraftSettings {
  readonly themeId: CampaignThemeId;
  readonly requestedRoles: readonly CampaignRequestedRole[];
  readonly includeContent: boolean;
  readonly locale: 'vi-VN';
  readonly platform: 'instagram';
  readonly objective: 'awareness' | 'consideration';
}

export interface DesignBaselineAnalysisRecord {
  readonly id: string;
  readonly sourceDraftRevision: number;
  readonly identityDigest: string;
  readonly facts: readonly [];
  readonly missingFields: readonly string[];
  readonly simulated: true;
  readonly provider: 'baseline';
  readonly createdAt: string;
}

export interface DesignConfirmedProfileRecord {
  readonly id: string;
  readonly version: number;
  readonly visualProfileId: string;
  readonly analysisId: string;
  readonly identityDigest: string;
  readonly confirmedAt: string;
  readonly simulated: true;
  readonly provider: 'baseline';
}

export interface DesignAnalysisJobRecord {
  readonly jobId: string;
  readonly campaignId: string;
  readonly projectId: string;
  readonly ownerUserId: string;
  readonly idempotencyKey: string;
  readonly inputDigest: string;
  readonly analysisId: string;
  readonly revision: number;
  readonly simulated: true;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface DesignCampaignDraftRecord {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly projectId: string;
  readonly productId: string;
  readonly ownerUserId: string;
  readonly revision: number;
  readonly state: DesignDraftStateKind;
  readonly title: string;
  readonly referenceIds: readonly string[];
  readonly primaryMediaId: string | null;
  readonly settings: DesignDraftSettings;
  readonly latestAnalysis: DesignBaselineAnalysisRecord | null;
  readonly latestAnalysisJobId: string | null;
  readonly confirmedProfile: DesignConfirmedProfileRecord | null;
  readonly latestGenerationJobId: string | null;
  readonly generationJobIds: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface DraftPatchInput {
  readonly expectedRevision: number;
  readonly title?: string;
  readonly referenceIds?: readonly string[];
  readonly primaryMediaId?: string | null;
  readonly settings?: DesignDraftSettings;
}

export const DEFAULT_DRAFT_SETTINGS: DesignDraftSettings = Object.freeze({
  themeId: 'botanical-editorial',
  requestedRoles: Object.freeze(['hero', 'packaging', 'lifestyle', 'artistic', 'texture'] as const),
  includeContent: false,
  locale: 'vi-VN',
  platform: 'instagram',
  objective: 'awareness',
});

export function computeProductIdentityDigest(input: {
  readonly productId: string;
  readonly name: string | null;
  readonly brand: string | null;
  readonly category: string | null;
  readonly summary: string | null;
  readonly primaryMediaId: string | null;
  readonly references: readonly { readonly id: string; readonly sha256: string }[];
}): string {
  const canonical = JSON.stringify({
    brand: input.brand ?? '',
    category: input.category ?? '',
    name: input.name ?? '',
    primaryMediaId: input.primaryMediaId ?? null,
    productId: input.productId,
    references: [...input.references]
      .map(ref => ({ id: ref.id, sha256: ref.sha256 }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    summary: input.summary ?? '',
  });
  return sha256Hex(Buffer.from(canonical, 'utf8'));
}

export function createInitialDraft(input: {
  readonly id: string;
  readonly projectId: string;
  readonly productId: string;
  readonly ownerUserId: string;
  readonly title: string;
  readonly nowIso: string;
}): DesignCampaignDraftRecord {
  const cleanTitle = input.title.trim().slice(0, 120) || 'Design Campaign';
  return Object.freeze({
    schemaVersion: DESIGN_DRAFT_SCHEMA_VERSION,
    id: input.id,
    projectId: input.projectId,
    productId: input.productId,
    ownerUserId: input.ownerUserId,
    revision: 1,
    state: 'DRAFT',
    title: cleanTitle,
    referenceIds: Object.freeze([]),
    primaryMediaId: null,
    settings: DEFAULT_DRAFT_SETTINGS,
    latestAnalysis: null,
    latestAnalysisJobId: null,
    confirmedProfile: null,
    latestGenerationJobId: null,
    generationJobIds: Object.freeze([]),
    createdAt: input.nowIso,
    updatedAt: input.nowIso,
  });
}

export function applyDraftPatch(
  draft: DesignCampaignDraftRecord,
  patch: DraftPatchInput,
  nowIso: string,
): DesignCampaignDraftRecord {
  if (draft.revision !== patch.expectedRevision) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_CONFLICT',
      `Draft revision conflict: expected ${patch.expectedRevision}, current is ${draft.revision}.`,
    );
  }

  const nextRefs = patch.referenceIds !== undefined ? Object.freeze([...patch.referenceIds]) : draft.referenceIds;
  const nextPrimary = patch.primaryMediaId !== undefined ? patch.primaryMediaId : draft.primaryMediaId;

  if (nextPrimary !== null && !nextRefs.includes(nextPrimary)) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_INVALID_INPUT',
      'primaryMediaId must be included in referenceIds.',
    );
  }
  if (nextRefs.length === 0 && nextPrimary !== null) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_INVALID_INPUT',
      'primaryMediaId must be null when referenceIds is empty.',
    );
  }

  const referencesChanged = patch.referenceIds !== undefined || patch.primaryMediaId !== undefined;
  // Mutating references invalidates any prior confirmation until re-analyzed and re-confirmed.
  const nextState: DesignDraftStateKind = referencesChanged ? 'DRAFT' : draft.state;
  const nextConfirmed = referencesChanged ? null : draft.confirmedProfile;

  return Object.freeze({
    ...draft,
    revision: draft.revision + 1,
    state: nextState,
    title: patch.title !== undefined ? patch.title.trim() : draft.title,
    referenceIds: nextRefs,
    primaryMediaId: nextPrimary,
    settings: patch.settings !== undefined ? Object.freeze({ ...patch.settings, requestedRoles: Object.freeze([...patch.settings.requestedRoles]) }) : draft.settings,
    confirmedProfile: nextConfirmed,
    updatedAt: nowIso,
  });
}

