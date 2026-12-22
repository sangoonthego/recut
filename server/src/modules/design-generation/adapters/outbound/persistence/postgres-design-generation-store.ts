import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, max, or, sql } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import {
  assets,
  productMedia,
  productProfileVersions,
  productSources,
  products,
  projects,
} from '../../../../../shared/database/schema';
import type {
  AssetVersionExportContext,
  ContentVersionExportContext,
  DesignGenerationStore,
  DesignGenerationTransaction,
  DesignStoredAssetMeta,
  OwnedDesignArtifactRecord,
  ProductIntelligenceConfirmationTrace,
  StoredAnalysisRecord,
  StoredAssetVersionRecord,
  StoredAttemptRecord,
  StoredCampaignRecord,
  StoredContentVersionRecord,
  StoredGenerationRecord,
  StoredIdempotencyRecord,
  StoredJobRecord,
  StoredPinnedReferenceRecord,
  StoredSlotRecord,
  StoredVisualProfileRecord,
} from '../../../application/ports/store';
import {
  DesignDomainError,
  type DesignApprovedFactItem,
  type DesignApprovedProfile,
  type DesignAttemptState,
  type DesignBaseProduct,
  type DesignCampaignPlan,
  type DesignCampaignState,
  type DesignContentStatus,
  type DesignCopyFields,
  type DesignCreativeContext,
  type DesignEffectiveRole,
  type DesignFactCandidate,
  type DesignFactField,
  type DesignInvocationEvidence,
  type DesignJobOperation,
  type DesignJobStage,
  type DesignJobState,
  type DesignOutcome,
  type DesignProductEvidence,
  type DesignProductFacts,
  type DesignProvenanceStamp,
  type DesignRequestedRole,
  type DesignReviewState,
  type DesignSettings,
  type DesignSlotState,
  type ImageGenerationSpec,
  type PrivateReferenceMetadata,
} from '../../../domain/model';
import {
  PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
  type ProductIntelligenceV2,
} from '../../../domain/product-intelligence';
import {
  designAnalyses,
  designAssetAttempts,
  designAssetSlots,
  designAssetVersions,
  designCampaigns,
  designContentVersions,
  designGenerations,
  designIdempotencyKeys,
  designJobs,
  designPinnedReferences,
  designReviewEvents,
  designVisualProfiles,
} from './postgres-schema';
import { hasDesignCampaignSoftDeleteSchema } from './postgres-campaign-workspace';

type Transaction = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
type Executor = RecutDatabase | Transaction;

const ACTIVE_STATES: readonly DesignJobState[] = ['QUEUED', 'RUNNING', 'CANCEL_PENDING'];
const EXPIRED_STATES: readonly DesignJobState[] = ['RUNNING', 'CANCEL_PENDING'];

function extractPgError(error: unknown): { readonly code?: string; readonly constraint?: string } {
  if (!error || typeof error !== 'object') return {};
  const record = error as Record<string, unknown>;
  const cause = record.cause && typeof record.cause === 'object'
    ? (record.cause as Record<string, unknown>)
    : undefined;
  const code = typeof cause?.code === 'string'
    ? cause.code
    : typeof record.code === 'string'
      ? record.code
      : undefined;
  const constraint = typeof cause?.constraint === 'string'
    ? cause.constraint
    : typeof record.constraint === 'string'
      ? record.constraint
      : undefined;
  return { code, constraint };
}

function asStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function initialStageForOperation(operation: DesignJobOperation): DesignJobStage {
  switch (operation) {
    case 'ANALYSIS':
      return 'ANALYZING';
    case 'CAMPAIGN':
      return 'PLANNING';
    case 'ASSET_REGEN':
      return 'GENERATING';
    case 'CONTENT_REGEN':
      return 'WRITING';
  }
}

const CAMPAIGN_BASE_COLUMNS = {
  id: designCampaigns.id,
  projectId: designCampaigns.projectId,
  productId: designCampaigns.productId,
  revision: designCampaigns.revision,
  state: designCampaigns.state,
  title: designCampaigns.title,
  referenceIds: designCampaigns.referenceIds,
  primaryMediaId: designCampaigns.primaryMediaId,
  settings: designCampaigns.settings,
  approvedProfileId: designCampaigns.approvedProfileId,
  approvedVisualProfileId: designCampaigns.approvedVisualProfileId,
  identityDigest: designCampaigns.identityDigest,
  createdAt: designCampaigns.createdAt,
  updatedAt: designCampaigns.updatedAt,
} as const;

type BaseCampaignRow = Omit<typeof designCampaigns.$inferSelect, 'deletedAt' | 'deletedBy'> & {
  deletedAt?: Date | null;
};

function mapCampaignRow(
  row: BaseCampaignRow,
  ownerUserId: string,
): StoredCampaignRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    productId: row.productId,
    ownerUserId,
    revision: row.revision,
    state: row.state as DesignCampaignState,
    title: row.title,
    referenceIds: row.referenceIds,
    primaryMediaId: row.primaryMediaId,
    settings: row.settings as unknown as DesignSettings,
    approvedProfileId: row.approvedProfileId,
    approvedVisualProfileId: row.approvedVisualProfileId,
    identityDigest: row.identityDigest,
    deletedAt: row.deletedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapAnalysisRow(row: typeof designAnalyses.$inferSelect): StoredAnalysisRecord {
  const rawEvidence = asObject(row.invocationEvidenceJson);
  const rawIntelligence = rawEvidence.productIntelligence;
  const cleanEvidence: Record<string, unknown> = { ...rawEvidence };
  delete cleanEvidence.productIntelligence;
  const intelligence =
    rawIntelligence
    && typeof rawIntelligence === 'object'
    && !Array.isArray(rawIntelligence)
    && (rawIntelligence as Record<string, unknown>).schemaVersion === PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION
      ? (rawIntelligence as ProductIntelligenceV2)
      : null;
  return {
    id: row.id,
    campaignId: row.campaignId,
    sourceDraftRevision: row.sourceDraftRevision,
    identityDigest: row.identityDigest,
    facts: row.factsJson as unknown as readonly DesignFactCandidate[],
    privateReferences: row.privateReferencesJson as unknown as readonly PrivateReferenceMetadata[],
    missingFields: row.missingFieldsJson as unknown as readonly DesignFactField[],
    invocationEvidence: cleanEvidence as unknown as DesignInvocationEvidence,
    intelligence,
    createdAt: row.createdAt,
  };
}

function mapVisualProfileRow(
  row: typeof designVisualProfiles.$inferSelect,
  profileVersionNo: number,
): StoredVisualProfileRecord {
  return {
    id: row.id,
    campaignId: row.campaignId,
    analysisId: row.analysisId,
    productProfileVersionId: row.productProfileVersionId,
    profileVersionNo,
    decisions: row.decisionsJson,
    visualFacts: row.visualFactsJson as unknown as readonly DesignApprovedFactItem[],
    approvedFacts: row.approvedFactsJson as unknown as readonly DesignApprovedFactItem[],
    confirmedBy: row.confirmedBy,
    confirmedAt: row.confirmedAt,
    createdAt: row.createdAt,
  };
}

function mapGenerationRow(row: typeof designGenerations.$inferSelect): StoredGenerationRecord {
  return {
    id: row.id,
    campaignId: row.campaignId,
    generationNo: row.generationNo,
    revision: row.revision,
    title: row.title,
    settings: row.settingsJson as unknown as DesignSettings,
    frozenContext: row.frozenContextJson as unknown as DesignCreativeContext,
    snapshotDigest: row.snapshotDigest,
    plan: row.planJson ? (row.planJson as unknown as DesignCampaignPlan) : null,
    planDigest: row.planDigest,
    eligibilityDigest: row.eligibilityDigest,
    acceptedFallbacks: row.acceptedFallbacksJson as unknown as readonly DesignRequestedRole[],
    initialOutcome: row.initialOutcome ? (row.initialOutcome as DesignOutcome) : null,
    contentStatus: row.contentStatus as DesignContentStatus,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapSlotRow(row: typeof designAssetSlots.$inferSelect): StoredSlotRecord {
  return {
    id: row.id,
    generationId: row.generationId,
    ordinal: row.ordinal,
    requestedRole: row.requestedRole as DesignRequestedRole,
    effectiveRole: row.effectiveRole as DesignEffectiveRole,
    revision: row.revision,
    jobState: row.jobState as DesignSlotState,
    currentVersionId: row.currentVersionId,
    candidateVersionId: row.candidateVersionId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapJobRow(row: typeof designJobs.$inferSelect): StoredJobRecord {
  return {
    id: row.id,
    campaignId: row.campaignId,
    generationId: row.generationId,
    slotId: row.slotId,
    operation: row.operation as DesignJobOperation,
    state: row.state as DesignJobState,
    stage: row.stage ? (row.stage as DesignJobStage) : null,
    attempt: row.attempt,
    maxAttempts: row.maxAttempts,
    revision: row.revision,
    simulated: row.simulated,
    leaseToken: row.leaseToken,
    leaseExpiresAt: row.leaseExpiresAt,
    nextRunAt: row.nextRunAt,
    resultAnalysisId: row.resultAnalysisId,
    resultVersionId: row.resultVersionId,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    errorRetryable: row.errorRetryable,
    requestId: row.requestId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
  };
}

function mapAttemptRow(row: typeof designAssetAttempts.$inferSelect): StoredAttemptRecord {
  return {
    id: row.id,
    slotId: row.slotId,
    jobId: row.jobId,
    attemptNo: row.attemptNo,
    state: row.state as DesignAttemptState,
    specDigest: row.specDigest,
    requestDigest: row.requestDigest,
    compiledSpec: row.compiledSpecJson ? (row.compiledSpecJson as unknown as ImageGenerationSpec) : null,
    workerEpoch: row.workerEpoch,
    workerRemoteId: row.workerRemoteId,
    stagedRefs: row.stagedRefsJson,
    receiptExpiresAt: row.receiptExpiresAt,
    downloadExpiresAt: row.downloadExpiresAt,
    leaseToken: row.leaseToken,
    leaseExpiresAt: row.leaseExpiresAt,
    provenance: row.provenanceJson,
    errorCode: row.errorCode,
    errorRetryable: row.errorRetryable,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapAssetVersionRow(row: typeof designAssetVersions.$inferSelect): StoredAssetVersionRecord {
  return {
    id: row.id,
    slotId: row.slotId,
    attemptId: row.attemptId,
    version: row.version,
    outputKind: row.outputKind as 'IMAGE' | 'THUMBNAIL',
    artifactAssetId: row.artifactAssetId,
    thumbnailAssetId: row.thumbnailAssetId,
    reviewState: row.reviewState as DesignReviewState,
    exportEligible: row.exportEligible,
    provenance: row.provenanceJson,
    createdAt: row.createdAt,
  };
}

function mapContentVersionRow(row: typeof designContentVersions.$inferSelect): StoredContentVersionRecord {
  return {
    id: row.id,
    generationId: row.generationId,
    version: row.version,
    source: row.source as 'MODEL' | 'USER',
    locale: row.locale as 'vi-VN',
    platform: row.platform as 'instagram',
    objective: row.objective as 'awareness' | 'consideration',
    fields: {
      headline: row.headline,
      caption: row.caption,
      cta: row.cta,
      hashtags: row.hashtagsJson,
    } satisfies DesignCopyFields,
    factIds: row.factIdsJson,
    promptDigest: row.promptDigest,
    invocationEvidence: row.invocationEvidenceJson
      ? (row.invocationEvidenceJson as unknown as DesignInvocationEvidence)
      : null,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

function mapProduct(
  row: typeof products.$inferSelect,
  rawPayload: Record<string, unknown> | null | undefined,
): DesignBaseProduct {
  const raw = asObject(rawPayload);
  const name = typeof raw.name === 'string' && raw.name.trim().length > 0 ? raw.name : (row.name ?? '');
  const brand = typeof raw.brand === 'string' && raw.brand.trim().length > 0 ? raw.brand : (row.brand ?? '');
  const category = (raw.category ?? row.category) === 'Cosmetics' ? 'Cosmetics' : 'Skincare';
  const description = typeof raw.description === 'string' ? raw.description : '';
  return {
    id: row.id,
    projectId: row.projectId,
    name,
    brand,
    category,
    description,
    ...(typeof raw.sourceUrl === 'string' && raw.sourceUrl.length > 0 ? { sourceUrl: raw.sourceUrl } : {}),
    ...(typeof raw.productType === 'string' && raw.productType.length > 0 ? { productType: raw.productType } : {}),
    benefits: asStrings(raw.benefits),
    ingredients: asStrings(raw.ingredients),
    claims: asStrings(raw.claims),
    ...(typeof raw.targetAudience === 'string' && raw.targetAudience.length > 0
      ? { targetAudience: raw.targetAudience }
      : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapApprovedProfile(
  row: typeof productProfileVersions.$inferSelect,
  projectId: string,
): DesignApprovedProfile {
  const trace = asObject(row.sourceTrace);
  const rawProvenance = asObject(trace.provenance);
  const provenance: DesignProvenanceStamp = {
    provider: typeof rawProvenance.provider === 'string' ? rawProvenance.provider : 'mock',
    modelVersion: typeof rawProvenance.modelVersion === 'string' ? rawProvenance.modelVersion : 'mock_v1',
    promptVersion: typeof rawProvenance.promptVersion === 'string' ? rawProvenance.promptVersion : 'mock_template_1',
    configurationVersion:
      typeof rawProvenance.configurationVersion === 'string'
        ? rawProvenance.configurationVersion
        : 'mock_config_1',
    inputDigest: typeof rawProvenance.inputDigest === 'string' ? rawProvenance.inputDigest : '0'.repeat(64),
    simulated: typeof rawProvenance.simulated === 'boolean' ? rawProvenance.simulated : true,
    createdAt:
      typeof rawProvenance.createdAt === 'string'
        ? rawProvenance.createdAt
        : (row.confirmedAt ?? row.createdAt).toISOString(),
  };

  const facts: DesignProductFacts = {
    name: row.name ?? '',
    brand: row.brand ?? '',
    category: row.category === 'Cosmetics' ? 'Cosmetics' : 'Skincare',
    summary: row.description ?? '',
    ...(typeof trace.productType === 'string' && trace.productType.length > 0
      ? { productType: trace.productType }
      : {}),
    benefits: asStrings(row.benefits),
    usps: asStrings(row.usps),
    ingredients: asStrings(row.ingredients),
    claims: asStrings(row.claims),
    ...(typeof row.targetAudience === 'string' && row.targetAudience.length > 0
      ? { targetAudience: row.targetAudience }
      : {}),
    useCases: asStrings(trace.useCases),
    evidence: Array.isArray(trace.evidence) ? (trace.evidence as DesignProductEvidence[]) : [],
    missingFields: asStrings(row.missingFields),
  };

  return {
    id: row.id,
    projectId,
    productId: row.productId,
    version: row.versionNo,
    facts,
    provenance,
    status: 'approved',
    confirmedAt: (row.confirmedAt ?? row.createdAt).toISOString(),
  };
}

class SqlDesignGenerationQueries {
  constructor(
    protected readonly executor: Executor,
    private readonly analysisOnly = false,
    protected readonly softDeleteReady: () => Promise<boolean> = () => Promise.resolve(false),
    private readonly allowedCampaignIds?: readonly string[],
  ) {}

  async findCampaignByProject(ownerUserId: string, projectId: string): Promise<StoredCampaignRecord | undefined> {
    const useSoftDelete = await this.softDeleteReady();
    const [row] = await this.executor
      .select({ campaign: CAMPAIGN_BASE_COLUMNS, ownerUserId: projects.ownerUserId })
      .from(designCampaigns)
      .innerJoin(projects, eq(projects.id, designCampaigns.projectId))
      .where(
        and(
          eq(designCampaigns.projectId, projectId),
          eq(projects.ownerUserId, ownerUserId),
          useSoftDelete ? isNull(designCampaigns.deletedAt) : undefined,
        ),
      )
      .limit(1);
    return row ? mapCampaignRow(row.campaign, row.ownerUserId) : undefined;
  }

  async findOwnedCampaign(ownerUserId: string, campaignId: string): Promise<StoredCampaignRecord | undefined> {
    const useSoftDelete = await this.softDeleteReady();
    const [row] = await this.executor
      .select({ campaign: CAMPAIGN_BASE_COLUMNS, ownerUserId: projects.ownerUserId })
      .from(designCampaigns)
      .innerJoin(projects, eq(projects.id, designCampaigns.projectId))
      .where(
        and(
          eq(designCampaigns.id, campaignId),
          eq(projects.ownerUserId, ownerUserId),
          useSoftDelete ? isNull(designCampaigns.deletedAt) : undefined,
        ),
      )
      .limit(1);
    return row ? mapCampaignRow(row.campaign, row.ownerUserId) : undefined;
  }

  async findCampaignById(campaignId: string): Promise<StoredCampaignRecord | undefined> {
    const [row] = await this.executor
      .select({ campaign: CAMPAIGN_BASE_COLUMNS, ownerUserId: projects.ownerUserId })
      .from(designCampaigns)
      .innerJoin(projects, eq(projects.id, designCampaigns.projectId))
      .where(eq(designCampaigns.id, campaignId))
      .limit(1);
    return row ? mapCampaignRow(row.campaign, row.ownerUserId) : undefined;
  }

  async findOwnedProduct(ownerUserId: string, projectId: string): Promise<DesignBaseProduct | undefined> {
    const [row] = await this.executor
      .select({ product: products })
      .from(products)
      .innerJoin(projects, eq(projects.id, products.projectId))
      .where(and(eq(products.projectId, projectId), eq(projects.ownerUserId, ownerUserId)))
      .limit(1);
    if (!row) return undefined;
    const [source] = await this.executor
      .select({ rawPayload: productSources.rawPayload })
      .from(productSources)
      .where(eq(productSources.productId, row.product.id))
      .orderBy(desc(productSources.createdAt))
      .limit(1);
    return mapProduct(row.product, source?.rawPayload);
  }

  async findProductByProject(projectId: string): Promise<DesignBaseProduct | undefined> {
    const [row] = await this.executor
      .select()
      .from(products)
      .where(eq(products.projectId, projectId))
      .limit(1);
    if (!row) return undefined;
    const [source] = await this.executor
      .select({ rawPayload: productSources.rawPayload })
      .from(productSources)
      .where(eq(productSources.productId, row.id))
      .orderBy(desc(productSources.createdAt))
      .limit(1);
    return mapProduct(row, source?.rawPayload);
  }

  async findAnalysisById(campaignId: string, analysisId: string): Promise<StoredAnalysisRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designAnalyses)
      .where(and(eq(designAnalyses.campaignId, campaignId), eq(designAnalyses.id, analysisId)))
      .limit(1);
    return row ? mapAnalysisRow(row) : undefined;
  }

  async findLatestAnalysisForCampaign(campaignId: string): Promise<StoredAnalysisRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designAnalyses)
      .where(eq(designAnalyses.campaignId, campaignId))
      .orderBy(desc(designAnalyses.createdAt), desc(designAnalyses.id))
      .limit(1);
    return row ? mapAnalysisRow(row) : undefined;
  }

  async findVisualProfileById(visualProfileId: string): Promise<StoredVisualProfileRecord | undefined> {
    const [row] = await this.executor
      .select({
        vp: designVisualProfiles,
        versionNo: productProfileVersions.versionNo,
      })
      .from(designVisualProfiles)
      .innerJoin(
        productProfileVersions,
        eq(productProfileVersions.id, designVisualProfiles.productProfileVersionId),
      )
      .where(eq(designVisualProfiles.id, visualProfileId))
      .limit(1);
    return row ? mapVisualProfileRow(row.vp, row.versionNo) : undefined;
  }

  async findApprovedProfileById(profileId: string): Promise<DesignApprovedProfile | undefined> {
    const [row] = await this.executor
      .select({
        profile: productProfileVersions,
        projectId: products.projectId,
      })
      .from(productProfileVersions)
      .innerJoin(products, eq(products.id, productProfileVersions.productId))
      .where(eq(productProfileVersions.id, profileId))
      .limit(1);
    return row ? mapApprovedProfile(row.profile, row.projectId) : undefined;
  }

  async listPinnedReferences(
    scopeKind: 'ANALYSIS' | 'GENERATION',
    scopeId: string,
  ): Promise<readonly StoredPinnedReferenceRecord[]> {
    const rows = await this.executor
      .select({
        pin: designPinnedReferences,
        storageKey: assets.storageKey,
      })
      .from(designPinnedReferences)
      .innerJoin(assets, eq(assets.id, designPinnedReferences.assetId))
      .where(
        and(
          eq(designPinnedReferences.scopeKind, scopeKind),
          eq(designPinnedReferences.scopeId, scopeId),
        ),
      )
      .orderBy(asc(designPinnedReferences.ordinal));
    return rows.map(({ pin, storageKey }) => ({
      id: pin.id,
      scopeKind: pin.scopeKind as 'ANALYSIS' | 'GENERATION',
      scopeId: pin.scopeId,
      ordinal: pin.ordinal,
      mediaId: pin.mediaId,
      assetId: pin.assetId,
      sourceSha256: pin.sourceSha256,
      derivativeSha256: pin.derivativeSha256,
      mimeType: pin.mimeType as 'image/jpeg' | 'image/png' | 'image/webp',
      width: pin.width,
      height: pin.height,
      sizeBytes: pin.sizeBytes,
      isPrimary: pin.isPrimary,
      storageKey,
      createdAt: pin.createdAt,
    }));
  }

  async findGenerationById(
    campaignId: string,
    generationId: string,
  ): Promise<StoredGenerationRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designGenerations)
      .where(and(eq(designGenerations.campaignId, campaignId), eq(designGenerations.id, generationId)))
      .limit(1);
    return row ? mapGenerationRow(row) : undefined;
  }

  async findOwnedGeneration(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
  ): Promise<StoredGenerationRecord | undefined> {
    const [row] = await this.executor
      .select({ generation: designGenerations })
      .from(designGenerations)
      .innerJoin(designCampaigns, eq(designCampaigns.id, designGenerations.campaignId))
      .innerJoin(projects, eq(projects.id, designCampaigns.projectId))
      .where(
        and(
          eq(designGenerations.id, generationId),
          eq(designCampaigns.id, campaignId),
          eq(projects.ownerUserId, ownerUserId),
        ),
      )
      .limit(1);
    return row ? mapGenerationRow(row.generation) : undefined;
  }

  async findLatestGenerationForCampaign(campaignId: string): Promise<StoredGenerationRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designGenerations)
      .where(eq(designGenerations.campaignId, campaignId))
      .orderBy(desc(designGenerations.generationNo))
      .limit(1);
    return row ? mapGenerationRow(row) : undefined;
  }

  async findSlotById(slotId: string): Promise<StoredSlotRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designAssetSlots)
      .where(eq(designAssetSlots.id, slotId))
      .limit(1);
    return row ? mapSlotRow(row) : undefined;
  }

  async listSlotsByGeneration(generationId: string): Promise<readonly StoredSlotRecord[]> {
    const rows = await this.executor
      .select()
      .from(designAssetSlots)
      .where(eq(designAssetSlots.generationId, generationId))
      .orderBy(asc(designAssetSlots.ordinal));
    return rows.map(mapSlotRow);
  }

  async listAssetVersionsBySlot(slotId: string): Promise<readonly StoredAssetVersionRecord[]> {
    const rows = await this.executor
      .select()
      .from(designAssetVersions)
      .where(eq(designAssetVersions.slotId, slotId))
      .orderBy(asc(designAssetVersions.version));
    return rows.map(mapAssetVersionRow);
  }

  async findAssetsByIds(assetIds: readonly string[]): Promise<ReadonlyMap<string, DesignStoredAssetMeta>> {
    const uniqueIds = [...new Set(assetIds)];
    if (uniqueIds.length === 0) return new Map();
    const rows = await this.executor
      .select({
        id: assets.id,
        mimeType: assets.mimeType,
        sizeBytes: assets.sizeBytes,
        checksum: assets.checksum,
        width: assets.width,
        height: assets.height,
      })
      .from(assets)
      .where(inArray(assets.id, uniqueIds));
    const map = new Map<string, DesignStoredAssetMeta>();
    for (const row of rows) {
      map.set(row.id, {
        id: row.id,
        mimeType: row.mimeType as 'image/png' | 'image/webp',
        sizeBytes: Number(row.sizeBytes),
        sha256: row.checksum ?? '',
        width: row.width ?? 0,
        height: row.height ?? 0,
      });
    }
    return map;
  }

  async findAssetVersionById(versionId: string): Promise<StoredAssetVersionRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designAssetVersions)
      .where(eq(designAssetVersions.id, versionId))
      .limit(1);
    return row ? mapAssetVersionRow(row) : undefined;
  }

  async findAssetVersionForSlot(
    slotId: string,
    versionId: string,
  ): Promise<StoredAssetVersionRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designAssetVersions)
      .where(and(eq(designAssetVersions.slotId, slotId), eq(designAssetVersions.id, versionId)))
      .limit(1);
    return row ? mapAssetVersionRow(row) : undefined;
  }

  async findAssetVersionWithContext(versionId: string): Promise<AssetVersionExportContext | undefined> {
    const [row] = await this.executor
      .select({
        version: designAssetVersions,
        slotId: designAssetSlots.id,
        requestedRole: designAssetSlots.requestedRole,
        effectiveRole: designAssetSlots.effectiveRole,
        generationId: designGenerations.id,
        campaignId: designCampaigns.id,
        ownerUserId: projects.ownerUserId,
        asset: assets,
      })
      .from(designAssetVersions)
      .innerJoin(designAssetSlots, eq(designAssetSlots.id, designAssetVersions.slotId))
      .innerJoin(designGenerations, eq(designGenerations.id, designAssetSlots.generationId))
      .innerJoin(designCampaigns, eq(designCampaigns.id, designGenerations.campaignId))
      .innerJoin(projects, eq(projects.id, designCampaigns.projectId))
      .innerJoin(assets, eq(assets.id, designAssetVersions.artifactAssetId))
      .where(eq(designAssetVersions.id, versionId))
      .limit(1);
    if (!row) return undefined;
    return {
      version: mapAssetVersionRow(row.version),
      slotId: row.slotId,
      requestedRole: row.requestedRole as DesignRequestedRole,
      effectiveRole: row.effectiveRole as DesignEffectiveRole,
      generationId: row.generationId,
      campaignId: row.campaignId,
      ownerUserId: row.ownerUserId,
      assetMeta: {
        id: row.asset.id,
        mimeType: row.asset.mimeType as 'image/png' | 'image/webp',
        sizeBytes: Number(row.asset.sizeBytes),
        sha256: row.asset.checksum ?? '',
        width: row.asset.width ?? 0,
        height: row.asset.height ?? 0,
      },
      assetStatus: row.asset.status ?? '',
    };
  }

  async listAttemptsBySlot(slotId: string): Promise<readonly StoredAttemptRecord[]> {
    const rows = await this.executor
      .select()
      .from(designAssetAttempts)
      .where(eq(designAssetAttempts.slotId, slotId))
      .orderBy(asc(designAssetAttempts.attemptNo));
    return rows.map(mapAttemptRow);
  }

  async listAttemptsByJob(jobId: string): Promise<readonly StoredAttemptRecord[]> {
    const rows = await this.executor
      .select()
      .from(designAssetAttempts)
      .where(eq(designAssetAttempts.jobId, jobId))
      .orderBy(asc(designAssetAttempts.createdAt), asc(designAssetAttempts.attemptNo));
    return rows.map(mapAttemptRow);
  }

  async findAttemptById(attemptId: string): Promise<StoredAttemptRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designAssetAttempts)
      .where(eq(designAssetAttempts.id, attemptId))
      .limit(1);
    return row ? mapAttemptRow(row) : undefined;
  }

  async findAssetVersionByAttemptId(attemptId: string): Promise<StoredAssetVersionRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designAssetVersions)
      .where(eq(designAssetVersions.attemptId, attemptId))
      .limit(1);
    return row ? mapAssetVersionRow(row) : undefined;
  }

  async findAssetStatusById(assetId: string): Promise<string | undefined> {
    const [row] = await this.executor
      .select({ status: assets.status })
      .from(assets)
      .where(eq(assets.id, assetId))
      .limit(1);
    return row?.status ?? undefined;
  }

  async findLatestContentVersion(generationId: string): Promise<StoredContentVersionRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designContentVersions)
      .where(eq(designContentVersions.generationId, generationId))
      .orderBy(desc(designContentVersions.version))
      .limit(1);
    return row ? mapContentVersionRow(row) : undefined;
  }

  async listContentVersions(generationId: string): Promise<readonly StoredContentVersionRecord[]> {
    const rows = await this.executor
      .select()
      .from(designContentVersions)
      .where(eq(designContentVersions.generationId, generationId))
      .orderBy(asc(designContentVersions.version));
    return rows.map(mapContentVersionRow);
  }

  async findContentVersionById(
    generationId: string,
    versionId: string,
  ): Promise<StoredContentVersionRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designContentVersions)
      .where(
        and(
          eq(designContentVersions.generationId, generationId),
          eq(designContentVersions.id, versionId),
        ),
      )
      .limit(1);
    return row ? mapContentVersionRow(row) : undefined;
  }

  async findContentVersionWithContext(versionId: string): Promise<ContentVersionExportContext | undefined> {
    const [row] = await this.executor
      .select({
        content: designContentVersions,
        campaignId: designCampaigns.id,
        ownerUserId: projects.ownerUserId,
      })
      .from(designContentVersions)
      .innerJoin(designGenerations, eq(designGenerations.id, designContentVersions.generationId))
      .innerJoin(designCampaigns, eq(designCampaigns.id, designGenerations.campaignId))
      .innerJoin(projects, eq(projects.id, designCampaigns.projectId))
      .where(eq(designContentVersions.id, versionId))
      .limit(1);
    if (!row) return undefined;
    return {
      content: mapContentVersionRow(row.content),
      campaignId: row.campaignId,
      ownerUserId: row.ownerUserId,
    };
  }

  async findOwnedJob(ownerUserId: string, jobId: string): Promise<StoredJobRecord | undefined> {
    const [row] = await this.executor
      .select({ job: designJobs })
      .from(designJobs)
      .innerJoin(designCampaigns, eq(designCampaigns.id, designJobs.campaignId))
      .innerJoin(projects, eq(projects.id, designCampaigns.projectId))
      .where(and(eq(designJobs.id, jobId), eq(projects.ownerUserId, ownerUserId)))
      .limit(1);
    return row ? mapJobRow(row.job) : undefined;
  }

  async findJobById(jobId: string): Promise<StoredJobRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designJobs)
      .where(eq(designJobs.id, jobId))
      .limit(1);
    return row ? mapJobRow(row) : undefined;
  }

  async findLatestAnalysisJob(campaignId: string): Promise<StoredJobRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designJobs)
      .where(and(eq(designJobs.campaignId, campaignId), eq(designJobs.operation, 'ANALYSIS')))
      .orderBy(desc(designJobs.createdAt), desc(designJobs.id))
      .limit(1);
    return row ? mapJobRow(row) : undefined;
  }

  async findPrimaryJobForGeneration(generationId: string): Promise<StoredJobRecord | undefined> {
    const [row] = await this.executor
      .select()
      .from(designJobs)
      .where(and(eq(designJobs.generationId, generationId), eq(designJobs.operation, 'CAMPAIGN')))
      .orderBy(desc(designJobs.createdAt))
      .limit(1);
    return row ? mapJobRow(row) : undefined;
  }

  async findActiveJobs(campaignId: string): Promise<readonly StoredJobRecord[]> {
    const rows = await this.executor
      .select()
      .from(designJobs)
      .where(and(eq(designJobs.campaignId, campaignId), inArray(designJobs.state, [...ACTIVE_STATES])))
      .orderBy(asc(designJobs.createdAt));
    return rows.map(mapJobRow);
  }

  async findActiveJobIds(campaignId: string): Promise<readonly string[]> {
    const rows = await this.executor
      .select({ id: designJobs.id })
      .from(designJobs)
      .where(and(eq(designJobs.campaignId, campaignId), inArray(designJobs.state, [...ACTIVE_STATES])))
      .orderBy(asc(designJobs.createdAt));
    return rows.map((row) => row.id);
  }

  async listExpiredLeasedJobs(now: Date): Promise<readonly StoredJobRecord[]> {
    const rows = await this.executor
      .select()
      .from(designJobs)
      .where(
        and(
          inArray(designJobs.state, [...EXPIRED_STATES]),
          isNotNull(designJobs.leaseExpiresAt),
          lte(designJobs.leaseExpiresAt, now),
          this.analysisOnly ? eq(designJobs.operation, 'ANALYSIS') : undefined,
          this.allowedCampaignIds && this.allowedCampaignIds.length > 0
            ? inArray(designJobs.campaignId, [...this.allowedCampaignIds])
            : undefined,
        ),
      )
      .orderBy(asc(designJobs.createdAt));
    return rows.map(mapJobRow);
  }

  async findOwnedDesignArtifact(
    ownerUserId: string,
    artifactId: string,
  ): Promise<OwnedDesignArtifactRecord | undefined> {
    const [row] = await this.executor
      .select({
        assetId: assets.id,
        versionId: designAssetVersions.id,
        slotId: designAssetSlots.id,
        generationId: designGenerations.id,
        campaignId: designCampaigns.id,
        storageKey: assets.storageKey,
        mimeType: assets.mimeType,
        sha256: assets.checksum,
        sizeBytes: assets.sizeBytes,
        width: assets.width,
        height: assets.height,
        reviewState: designAssetVersions.reviewState,
        assetStatus: assets.status,
        effectiveRole: designAssetSlots.effectiveRole,
        version: designAssetVersions.version,
      })
      .from(designAssetVersions)
      .innerJoin(designAssetSlots, eq(designAssetSlots.id, designAssetVersions.slotId))
      .innerJoin(designGenerations, eq(designGenerations.id, designAssetSlots.generationId))
      .innerJoin(designCampaigns, eq(designCampaigns.id, designGenerations.campaignId))
      .innerJoin(projects, eq(projects.id, designCampaigns.projectId))
      .innerJoin(
        assets,
        or(
          eq(assets.id, designAssetVersions.artifactAssetId),
          eq(assets.id, designAssetVersions.thumbnailAssetId),
        ),
      )
      .where(and(eq(assets.id, artifactId), eq(projects.ownerUserId, ownerUserId)))
      .limit(1);
    if (!row) return undefined;
    return {
      assetId: row.assetId,
      versionId: row.versionId,
      slotId: row.slotId,
      generationId: row.generationId,
      campaignId: row.campaignId,
      storageKey: row.storageKey,
      mimeType: row.mimeType as 'image/png' | 'image/webp',
      sha256: row.sha256 ?? '',
      sizeBytes: Number(row.sizeBytes),
      width: row.width ?? 0,
      height: row.height ?? 0,
      reviewState: row.reviewState as DesignReviewState,
      assetStatus: row.assetStatus ?? '',
      effectiveRole: row.effectiveRole as DesignEffectiveRole,
      version: row.version,
    };
  }
}

class SqlDesignGenerationTransaction
  extends SqlDesignGenerationQueries
  implements DesignGenerationTransaction
{
  constructor(
    private readonly trx: Transaction,
    softDeleteReady: () => Promise<boolean> = () => Promise.resolve(false),
  ) {
    super(trx, false, softDeleteReady);
  }

  async lockOwnedProject(ownerUserId: string, projectId: string): Promise<{ readonly id: string } | undefined> {
    const [row] = await this.trx
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.ownerUserId, ownerUserId)))
      .for('update');
    return row;
  }

  async lockOwnedCampaign(
    ownerUserId: string,
    campaignId: string,
  ): Promise<StoredCampaignRecord | undefined> {
    const useSoftDelete = await this.softDeleteReady();
    const activeDeleteGuard = useSoftDelete ? sql`and dc.deleted_at is null` : sql``;
    const result = await this.trx.execute<{ id: string; owner_user_id: string }>(sql`
      select dc.id, p.owner_user_id
      from ${designCampaigns} dc
      inner join ${projects} p on p.id = dc.project_id
      where dc.id = ${campaignId} and p.owner_user_id = ${ownerUserId}
        and p.status is distinct from 'ARCHIVED'
        ${activeDeleteGuard}
      for update of dc
    `);
    const locked = result.rows[0];
    if (!locked) return undefined;
    const [row] = await this.trx
      .select(CAMPAIGN_BASE_COLUMNS)
      .from(designCampaigns)
      .where(eq(designCampaigns.id, locked.id))
      .limit(1);
    return row ? mapCampaignRow(row, locked.owner_user_id) : undefined;
  }

  async findIdempotencyKey(
    ownerUserId: string,
    operation: string,
    targetId: string,
    idempotencyKey: string,
  ): Promise<StoredIdempotencyRecord | undefined> {
    const [row] = await this.trx
      .select()
      .from(designIdempotencyKeys)
      .where(
        and(
          eq(designIdempotencyKeys.ownerUserId, ownerUserId),
          eq(designIdempotencyKeys.operation, operation),
          eq(designIdempotencyKeys.targetId, targetId),
          eq(designIdempotencyKeys.idempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);
    if (!row) return undefined;
    return {
      id: row.id,
      ownerUserId: row.ownerUserId,
      operation: row.operation,
      targetId: row.targetId,
      idempotencyKey: row.idempotencyKey,
      requestDigest: row.requestDigest,
      responseStatus: row.responseStatus,
      responseBody: row.responseBody,
      locationHeader: row.locationHeader,
      createdAt: row.createdAt,
    };
  }

  async recordIdempotencyKey(
    record: Omit<StoredIdempotencyRecord, 'createdAt'> & { readonly createdAt: Date },
  ): Promise<void> {
    await this.trx.execute(sql`savepoint design_idem_sp`);
    try {
      await this.trx.insert(designIdempotencyKeys).values({
        id: record.id,
        ownerUserId: record.ownerUserId,
        operation: record.operation,
        targetId: record.targetId,
        idempotencyKey: record.idempotencyKey,
        requestDigest: record.requestDigest,
        responseStatus: record.responseStatus,
        responseBody: record.responseBody,
        locationHeader: record.locationHeader,
        createdAt: record.createdAt,
      });
      await this.trx.execute(sql`release savepoint design_idem_sp`);
    } catch (error) {
      const pg = extractPgError(error);
      if (pg.code === '23505') {
        await this.trx.execute(sql`rollback to savepoint design_idem_sp`);
        await this.trx.execute(sql`release savepoint design_idem_sp`);
        const existing = await this.findIdempotencyKey(
          record.ownerUserId,
          record.operation,
          record.targetId,
          record.idempotencyKey,
        );
        if (existing && existing.requestDigest !== record.requestDigest) {
          throw new DesignDomainError(
            'IDEMPOTENCY_CONFLICT',
            'Idempotency-Key was already used with a different request payload.',
          );
        }
        return;
      }
      await this.trx.execute(sql`rollback to savepoint design_idem_sp`);
      await this.trx.execute(sql`release savepoint design_idem_sp`);
      throw error;
    }
  }

  async insertCampaign(campaign: StoredCampaignRecord): Promise<void> {
    const useSoftDelete = await this.softDeleteReady();
    if (useSoftDelete) {
      await this.trx.insert(designCampaigns).values({
        id: campaign.id,
        projectId: campaign.projectId,
        productId: campaign.productId,
        revision: campaign.revision,
        state: campaign.state,
        title: campaign.title,
        referenceIds: [...campaign.referenceIds],
        primaryMediaId: campaign.primaryMediaId,
        settings: campaign.settings as unknown as Record<string, unknown>,
        approvedProfileId: campaign.approvedProfileId,
        approvedVisualProfileId: campaign.approvedVisualProfileId,
        identityDigest: campaign.identityDigest,
        createdAt: campaign.createdAt,
        updatedAt: campaign.updatedAt,
      });
      return;
    }
    await this.trx.execute(sql`
      insert into design_campaigns (
        id, project_id, product_id, revision, state, title,
        reference_ids, primary_media_id, settings,
        approved_profile_id, approved_visual_profile_id,
        identity_digest, created_at, updated_at
      ) values (
        ${campaign.id}::uuid, ${campaign.projectId}::uuid, ${campaign.productId}::uuid,
        ${campaign.revision}, ${campaign.state}, ${campaign.title},
        ${JSON.stringify([...campaign.referenceIds])}::jsonb, ${campaign.primaryMediaId}::uuid,
        ${JSON.stringify(campaign.settings)}::jsonb,
        ${campaign.approvedProfileId}::uuid, ${campaign.approvedVisualProfileId}::uuid,
        ${campaign.identityDigest}, ${campaign.createdAt}, ${campaign.updatedAt}
      )
    `);
  }

  private async lockSourceMedia(mediaIds: readonly string[]): Promise<void> {
    if (mediaIds.length === 0) return;
    const uniqueIds = [...new Set(mediaIds)];
    // Serialize membership and snapshot publication with ProductMedia deletion.
    const locked = await this.trx.select({ id: productMedia.id }).from(productMedia)
      .where(inArray(productMedia.id, uniqueIds)).orderBy(asc(productMedia.id)).for('key share');
    if (locked.length !== uniqueIds.length) {
      throw new DesignDomainError('DESIGN_REFERENCE_REQUIRED', 'Selected reference is unavailable.');
    }
  }

  async updateCampaignDraft(input: {
    readonly campaignId: string;
    readonly expectedRevision: number;
    readonly nextRevision: number;
    readonly state: DesignCampaignState;
    readonly title: string;
    readonly referenceIds: readonly string[];
    readonly primaryMediaId: string | null;
    readonly settings: DesignSettings;
    readonly approvedProfileId: string | null;
    readonly approvedVisualProfileId: string | null;
    readonly identityDigest: string;
    readonly updatedAt: Date;
  }): Promise<boolean> {
    await this.lockSourceMedia(input.referenceIds);
    const updated = await this.trx
      .update(designCampaigns)
      .set({
        revision: input.nextRevision,
        state: input.state,
        title: input.title,
        referenceIds: [...input.referenceIds],
        primaryMediaId: input.primaryMediaId,
        settings: input.settings as unknown as Record<string, unknown>,
        approvedProfileId: input.approvedProfileId,
        approvedVisualProfileId: input.approvedVisualProfileId,
        identityDigest: input.identityDigest,
        updatedAt: input.updatedAt,
      })
      .where(
        and(
          eq(designCampaigns.id, input.campaignId),
          eq(designCampaigns.revision, input.expectedRevision),
        ),
      )
      .returning({ id: designCampaigns.id });
    return updated.length > 0;
  }

  async insertAnalysis(record: {
    readonly id: string;
    readonly campaignId: string;
    readonly sourceDraftRevision: number;
    readonly identityDigest: string;
    readonly facts: readonly DesignFactCandidate[];
    readonly privateReferences: readonly PrivateReferenceMetadata[];
    readonly missingFields: readonly DesignFactField[];
    readonly invocationEvidence: DesignInvocationEvidence;
    readonly intelligence?: ProductIntelligenceV2 | null;
    readonly createdAt: Date;
  }): Promise<void> {
    await this.trx.insert(designAnalyses).values({
      id: record.id,
      campaignId: record.campaignId,
      sourceDraftRevision: record.sourceDraftRevision,
      identityDigest: record.identityDigest,
      factsJson: record.facts as unknown as Record<string, unknown>[],
      privateReferencesJson: record.privateReferences as unknown as Record<string, unknown>[],
      missingFieldsJson: [...record.missingFields],
      invocationEvidenceJson: {
        ...(record.invocationEvidence as unknown as Record<string, unknown>),
        ...(record.intelligence ? { productIntelligence: record.intelligence } : {}),
      },
      createdAt: record.createdAt,
    });
  }

  async insertDesignAsset(input: {
    readonly assetId: string;
    readonly projectId: string;
    readonly uploadedBy: string;
    readonly storageKey: string;
    readonly mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    readonly sizeBytes: number;
    readonly width: number;
    readonly height: number;
    readonly sha256: string;
    readonly kind: 'design-derivative' | 'design-artifact';
    readonly provider?: string;
    readonly expectPending?: boolean;
    readonly createdAt: Date;
  }): Promise<void> {
    if (input.expectPending) {
      const promoted = await this.trx
        .update(assets)
        .set({
          status: 'ready',
          mimeType: input.mimeType,
          sizeBytes: BigInt(input.sizeBytes),
          width: input.width,
          height: input.height,
          checksum: input.sha256,
        })
        .where(and(eq(assets.id, input.assetId), eq(assets.status, 'pending')))
        .returning({ id: assets.id });
      if (promoted.length === 0) {
        throw new DesignDomainError(
          'DESIGN_INTEGRITY_FAILED',
          'Pending asset intent is no longer active for publication.',
          false,
        );
      }
      return;
    }

    const providerTag = input.provider ?? 'design';
    await this.trx.insert(assets).values({
      id: input.assetId,
      projectId: input.projectId,
      uploadedBy: input.uploadedBy,
      assetType: 'image',
      storageProvider: 'other',
      storageKey: input.storageKey,
      mimeType: input.mimeType,
      sizeBytes: BigInt(input.sizeBytes),
      width: input.width,
      height: input.height,
      checksum: input.sha256,
      status: 'ready',
      metadata: { provider: providerTag, kind: input.kind },
      createdAt: input.createdAt,
    });
  }

  async insertPinnedReferences(records: readonly StoredPinnedReferenceRecord[]): Promise<void> {
    if (records.length === 0) return;
    await this.lockSourceMedia(records.map(record => record.mediaId));
    await this.trx.insert(designPinnedReferences).values(
      records.map((record) => ({
        id: record.id,
        scopeKind: record.scopeKind,
        scopeId: record.scopeId,
        ordinal: record.ordinal,
        mediaId: record.mediaId,
        assetId: record.assetId,
        sourceSha256: record.sourceSha256,
        derivativeSha256: record.derivativeSha256,
        mimeType: record.mimeType,
        width: record.width,
        height: record.height,
        sizeBytes: record.sizeBytes,
        isPrimary: record.isPrimary,
        createdAt: record.createdAt,
      })),
    );
  }

  async createApprovedProfileAndVisualProfile(input: {
    readonly productId: string;
    readonly profileId: string;
    readonly canonicalFacts: DesignProductFacts;
    readonly provenance: Record<string, unknown>;
    readonly productIntelligenceTrace?: ProductIntelligenceConfirmationTrace;
    readonly visualProfileId: string;
    readonly campaignId: string;
    readonly analysisId: string;
    readonly decisions: readonly Record<string, unknown>[];
    readonly visualFacts: readonly DesignApprovedFactItem[];
    readonly approvedFacts: readonly DesignApprovedFactItem[];
    readonly confirmedBy: string;
    readonly confirmedAt: Date;
  }): Promise<{ readonly profileVersionNo: number }> {
    await this.trx.execute(
      sql`select id from ${products} where ${products.id} = ${input.productId} for update`,
    );
    const [maxVersionRow] = await this.trx
      .select({ value: max(productProfileVersions.versionNo) })
      .from(productProfileVersions)
      .where(eq(productProfileVersions.productId, input.productId));
    const nextVersion = (maxVersionRow?.value ?? 0) + 1;

    await this.trx
      .update(productProfileVersions)
      .set({ status: 'superseded' })
      .where(
        and(
          eq(productProfileVersions.productId, input.productId),
          eq(productProfileVersions.status, 'approved'),
        ),
      );

    await this.trx.insert(productProfileVersions).values({
      id: input.profileId,
      productId: input.productId,
      versionNo: nextVersion,
      status: 'approved',
      name: input.canonicalFacts.name,
      brand: input.canonicalFacts.brand,
      category: input.canonicalFacts.category,
      description: input.canonicalFacts.summary,
      benefits: [...input.canonicalFacts.benefits],
      usps: [...input.canonicalFacts.usps],
      ingredients: [...input.canonicalFacts.ingredients],
      claims: [...input.canonicalFacts.claims],
      targetAudience: input.canonicalFacts.targetAudience ?? null,
      missingFields: [...input.canonicalFacts.missingFields],
      sourceTrace: {
        ...(input.canonicalFacts.productType ? { productType: input.canonicalFacts.productType } : {}),
        useCases: [...input.canonicalFacts.useCases],
        evidence: [...input.canonicalFacts.evidence],
        provenance: input.provenance,
        ...(input.productIntelligenceTrace ? { productIntelligence: input.productIntelligenceTrace } : {}),
      },
      aiRunId: null,
      confirmedBy: input.confirmedBy,
      confirmedAt: input.confirmedAt,
      createdAt: input.confirmedAt,
    });

    await this.trx.insert(designVisualProfiles).values({
      id: input.visualProfileId,
      campaignId: input.campaignId,
      analysisId: input.analysisId,
      productProfileVersionId: input.profileId,
      decisionsJson: [...input.decisions],
      visualFactsJson: input.visualFacts as unknown as Record<string, unknown>[],
      approvedFactsJson: input.approvedFacts as unknown as Record<string, unknown>[],
      confirmedBy: input.confirmedBy,
      confirmedAt: input.confirmedAt,
      createdAt: input.confirmedAt,
    });

    return { profileVersionNo: nextVersion };
  }

  async nextGenerationNo(campaignId: string): Promise<number> {
    const [row] = await this.trx
      .select({ value: max(designGenerations.generationNo) })
      .from(designGenerations)
      .where(eq(designGenerations.campaignId, campaignId));
    return (row?.value ?? 0) + 1;
  }

  async nextAssetVersionNo(slotId: string): Promise<number> {
    const [row] = await this.trx
      .select({ value: max(designAssetVersions.version) })
      .from(designAssetVersions)
      .where(eq(designAssetVersions.slotId, slotId));
    return (row?.value ?? 0) + 1;
  }

  async nextContentVersionNo(generationId: string): Promise<number> {
    const [row] = await this.trx
      .select({ value: max(designContentVersions.version) })
      .from(designContentVersions)
      .where(eq(designContentVersions.generationId, generationId));
    return (row?.value ?? 0) + 1;
  }

  async insertGeneration(record: StoredGenerationRecord): Promise<void> {
    await this.trx.insert(designGenerations).values({
      id: record.id,
      campaignId: record.campaignId,
      generationNo: record.generationNo,
      revision: record.revision,
      title: record.title,
      settingsJson: record.settings as unknown as Record<string, unknown>,
      frozenContextJson: record.frozenContext as unknown as Record<string, unknown>,
      snapshotDigest: record.snapshotDigest,
      planJson: record.plan ? (record.plan as unknown as Record<string, unknown>) : null,
      planDigest: record.planDigest,
      eligibilityDigest: record.eligibilityDigest,
      acceptedFallbacksJson: [...record.acceptedFallbacks],
      initialOutcome: record.initialOutcome,
      contentStatus: record.contentStatus,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    });
  }

  async lockGeneration(generationId: string): Promise<StoredGenerationRecord | undefined> {
    const [row] = await this.trx
      .select()
      .from(designGenerations)
      .where(eq(designGenerations.id, generationId))
      .for('update');
    return row ? mapGenerationRow(row) : undefined;
  }

  async updateGenerationPlan(input: {
    readonly generationId: string;
    readonly plan: DesignCampaignPlan;
    readonly planDigest: string;
    readonly updatedAt: Date;
  }): Promise<void> {
    await this.trx
      .update(designGenerations)
      .set({
        planJson: input.plan as unknown as Record<string, unknown>,
        planDigest: input.planDigest,
        revision: sql`${designGenerations.revision} + 1`,
        updatedAt: input.updatedAt,
      })
      .where(eq(designGenerations.id, input.generationId));
  }

  async updateGenerationOutcome(input: {
    readonly generationId: string;
    readonly initialOutcome: DesignOutcome | null;
    readonly contentStatus: DesignContentStatus;
    readonly updatedAt: Date;
  }): Promise<void> {
    await this.trx
      .update(designGenerations)
      .set({
        initialOutcome: input.initialOutcome,
        contentStatus: input.contentStatus,
        revision: sql`${designGenerations.revision} + 1`,
        updatedAt: input.updatedAt,
      })
      .where(eq(designGenerations.id, input.generationId));
  }

  async insertSlots(slots: readonly StoredSlotRecord[]): Promise<void> {
    if (slots.length === 0) return;
    await this.trx.insert(designAssetSlots).values(
      slots.map((slot) => ({
        id: slot.id,
        generationId: slot.generationId,
        ordinal: slot.ordinal,
        requestedRole: slot.requestedRole,
        effectiveRole: slot.effectiveRole,
        revision: slot.revision,
        jobState: slot.jobState,
        currentVersionId: slot.currentVersionId,
        candidateVersionId: slot.candidateVersionId,
        createdAt: slot.createdAt,
        updatedAt: slot.updatedAt,
      })),
    );
  }

  async lockOwnedSlot(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    slotId: string,
  ): Promise<StoredSlotRecord | undefined> {
    const result = await this.trx.execute<{ id: string }>(sql`
      select s.id
      from ${designAssetSlots} s
      inner join ${designGenerations} g on g.id = s.generation_id
      inner join ${designCampaigns} dc on dc.id = g.campaign_id
      inner join ${projects} p on p.id = dc.project_id
      where s.id = ${slotId}
        and g.id = ${generationId}
        and dc.id = ${campaignId}
        and p.owner_user_id = ${ownerUserId}
      for update of s
    `);
    const locked = result.rows[0];
    if (!locked) return undefined;
    const [row] = await this.trx
      .select()
      .from(designAssetSlots)
      .where(eq(designAssetSlots.id, locked.id))
      .limit(1);
    return row ? mapSlotRow(row) : undefined;
  }

  async updateSlotState(input: {
    readonly slotId: string;
    readonly expectedRevision: number;
    readonly jobState: DesignSlotState;
    readonly currentVersionId?: string | null;
    readonly candidateVersionId?: string | null;
    readonly updatedAt: Date;
  }): Promise<boolean> {
    const updated = await this.trx
      .update(designAssetSlots)
      .set({
        revision: sql`${designAssetSlots.revision} + 1`,
        jobState: input.jobState,
        ...(input.currentVersionId !== undefined ? { currentVersionId: input.currentVersionId } : {}),
        ...(input.candidateVersionId !== undefined ? { candidateVersionId: input.candidateVersionId } : {}),
        updatedAt: input.updatedAt,
      })
      .where(
        and(
          eq(designAssetSlots.id, input.slotId),
          eq(designAssetSlots.revision, input.expectedRevision),
        ),
      )
      .returning({ id: designAssetSlots.id });
    return updated.length > 0;
  }

  async insertJob(job: StoredJobRecord): Promise<{ simulated: boolean }> {
    try {
      const [accepted] = await this.trx.insert(designJobs).values({
        id: job.id,
        campaignId: job.campaignId,
        generationId: job.generationId,
        slotId: job.slotId,
        operation: job.operation,
        state: job.state,
        stage: job.stage,
        attempt: job.attempt,
        maxAttempts: job.maxAttempts,
        revision: job.revision,
        simulated: job.simulated,
        leaseToken: job.leaseToken,
        leaseExpiresAt: job.leaseExpiresAt,
        nextRunAt: job.nextRunAt,
        resultAnalysisId: job.resultAnalysisId,
        resultVersionId: job.resultVersionId,
        errorCode: job.errorCode,
        errorMessage: job.errorMessage,
        errorRetryable: job.errorRetryable,
        requestId: job.requestId,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
        startedAt: job.startedAt,
        completedAt: job.completedAt,
      }).returning({ simulated: designJobs.simulated });
      return accepted;
    } catch (error) {
      const pg = extractPgError(error);
      if (pg.code === '23505' && pg.constraint?.startsWith('design_jobs_one_active_')) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'An active job already exists for this scope.',
        );
      }
      throw error;
    }
  }

  async lockJob(jobId: string): Promise<StoredJobRecord | undefined> {
    const [row] = await this.trx
      .select()
      .from(designJobs)
      .where(eq(designJobs.id, jobId))
      .for('update');
    return row ? mapJobRow(row) : undefined;
  }

  async lockOwnedJob(ownerUserId: string, jobId: string): Promise<StoredJobRecord | undefined> {
    const useSoftDelete = await this.softDeleteReady();
    const activeDeleteGuard = useSoftDelete ? sql`and dc.deleted_at is null` : sql``;
    const result = await this.trx.execute<{ id: string }>(sql`
      select j.id
      from ${designJobs} j
      inner join ${designCampaigns} dc on dc.id = j.campaign_id
      inner join ${projects} p on p.id = dc.project_id
      where j.id = ${jobId} and p.owner_user_id = ${ownerUserId}
        ${activeDeleteGuard}
      for update of j
    `);
    const locked = result.rows[0];
    if (!locked) return undefined;
    const [row] = await this.trx
      .select()
      .from(designJobs)
      .where(eq(designJobs.id, locked.id))
      .limit(1);
    return row ? mapJobRow(row) : undefined;
  }

  async transitionJobState(input: {
    readonly jobId: string;
    readonly expectedRevision: number;
    readonly state: DesignJobState;
    readonly stage: DesignJobStage | null;
    readonly attempt?: number;
    readonly leaseToken?: string | null;
    readonly leaseExpiresAt?: Date | null;
    readonly nextRunAt?: Date | null;
    readonly resultAnalysisId?: string | null;
    readonly resultVersionId?: string | null;
    readonly errorCode?: string | null;
    readonly errorMessage?: string | null;
    readonly errorRetryable?: boolean | null;
    readonly startedAt?: Date | null;
    readonly completedAt?: Date | null;
    readonly updatedAt: Date;
  }): Promise<boolean> {
    try {
      const updated = await this.trx
        .update(designJobs)
        .set({
          revision: sql`${designJobs.revision} + 1`,
          state: input.state,
          stage: input.stage,
          ...(input.attempt !== undefined ? { attempt: input.attempt } : {}),
          ...(input.leaseToken !== undefined ? { leaseToken: input.leaseToken } : {}),
          ...(input.leaseExpiresAt !== undefined ? { leaseExpiresAt: input.leaseExpiresAt } : {}),
          ...(input.nextRunAt !== undefined ? { nextRunAt: input.nextRunAt } : {}),
          ...(input.resultAnalysisId !== undefined ? { resultAnalysisId: input.resultAnalysisId } : {}),
          ...(input.resultVersionId !== undefined ? { resultVersionId: input.resultVersionId } : {}),
          ...(input.errorCode !== undefined ? { errorCode: input.errorCode } : {}),
          ...(input.errorMessage !== undefined ? { errorMessage: input.errorMessage } : {}),
          ...(input.errorRetryable !== undefined ? { errorRetryable: input.errorRetryable } : {}),
          ...(input.startedAt !== undefined ? { startedAt: input.startedAt } : {}),
          ...(input.completedAt !== undefined ? { completedAt: input.completedAt } : {}),
          updatedAt: input.updatedAt,
        })
        .where(
          and(
            eq(designJobs.id, input.jobId),
            eq(designJobs.revision, input.expectedRevision),
          ),
        )
        .returning({ id: designJobs.id });
      return updated.length > 0;
    } catch (error) {
      const pg = extractPgError(error);
      if (pg.code === '23505' && pg.constraint?.startsWith('design_jobs_one_active_')) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'An active job already exists for this scope.',
        );
      }
      throw error;
    }
  }

  async insertAttempt(attempt: StoredAttemptRecord): Promise<void> {
    await this.trx.insert(designAssetAttempts).values({
      id: attempt.id,
      slotId: attempt.slotId,
      jobId: attempt.jobId,
      attemptNo: attempt.attemptNo,
      state: attempt.state,
      specDigest: attempt.specDigest,
      requestDigest: attempt.requestDigest,
      compiledSpecJson: attempt.compiledSpec
        ? (attempt.compiledSpec as unknown as Record<string, unknown>)
        : null,
      workerEpoch: attempt.workerEpoch,
      workerRemoteId: attempt.workerRemoteId,
      stagedRefsJson: attempt.stagedRefs ? [...attempt.stagedRefs] : null,
      receiptExpiresAt: attempt.receiptExpiresAt,
      downloadExpiresAt: attempt.downloadExpiresAt,
      leaseToken: attempt.leaseToken,
      leaseExpiresAt: attempt.leaseExpiresAt,
      provenanceJson: attempt.provenance,
      errorCode: attempt.errorCode,
      errorRetryable: attempt.errorRetryable,
      createdAt: attempt.createdAt,
      updatedAt: attempt.updatedAt,
    });
  }

  async lockAttempt(attemptId: string): Promise<StoredAttemptRecord | undefined> {
    const [row] = await this.trx
      .select()
      .from(designAssetAttempts)
      .where(eq(designAssetAttempts.id, attemptId))
      .for('update');
    return row ? mapAttemptRow(row) : undefined;
  }

  async updateAttemptState(input: {
    readonly attemptId: string;
    readonly state: DesignAttemptState;
    readonly specDigest?: string | null;
    readonly requestDigest?: string | null;
    readonly compiledSpec?: ImageGenerationSpec | null;
    readonly workerEpoch?: string | null;
    readonly workerRemoteId?: string | null;
    readonly stagedRefs?: readonly Record<string, unknown>[] | null;
    readonly receiptExpiresAt?: Date | null;
    readonly downloadExpiresAt?: Date | null;
    readonly leaseToken?: string | null;
    readonly leaseExpiresAt?: Date | null;
    readonly provenance?: Record<string, unknown> | null;
    readonly errorCode?: string | null;
    readonly errorRetryable?: boolean | null;
    readonly updatedAt: Date;
  }): Promise<void> {
    await this.trx
      .update(designAssetAttempts)
      .set({
        state: input.state,
        ...(input.specDigest !== undefined ? { specDigest: input.specDigest } : {}),
        ...(input.requestDigest !== undefined ? { requestDigest: input.requestDigest } : {}),
        ...(input.compiledSpec !== undefined
          ? {
            compiledSpecJson: input.compiledSpec
              ? (input.compiledSpec as unknown as Record<string, unknown>)
              : null,
          }
          : {}),
        ...(input.workerEpoch !== undefined ? { workerEpoch: input.workerEpoch } : {}),
        ...(input.workerRemoteId !== undefined ? { workerRemoteId: input.workerRemoteId } : {}),
        ...(input.stagedRefs !== undefined
          ? { stagedRefsJson: input.stagedRefs ? [...input.stagedRefs] : null }
          : {}),
        ...(input.receiptExpiresAt !== undefined ? { receiptExpiresAt: input.receiptExpiresAt } : {}),
        ...(input.downloadExpiresAt !== undefined ? { downloadExpiresAt: input.downloadExpiresAt } : {}),
        ...(input.leaseToken !== undefined ? { leaseToken: input.leaseToken } : {}),
        ...(input.leaseExpiresAt !== undefined ? { leaseExpiresAt: input.leaseExpiresAt } : {}),
        ...(input.provenance !== undefined ? { provenanceJson: input.provenance } : {}),
        ...(input.errorCode !== undefined ? { errorCode: input.errorCode } : {}),
        ...(input.errorRetryable !== undefined ? { errorRetryable: input.errorRetryable } : {}),
        updatedAt: input.updatedAt,
      })
      .where(eq(designAssetAttempts.id, input.attemptId));
  }

  async insertAssetAndVersion(input: {
    readonly projectId: string;
    readonly uploadedBy: string;
    readonly assetId: string;
    readonly storageKey: string;
    readonly mimeType: 'image/png' | 'image/webp';
    readonly sizeBytes: number;
    readonly width: number;
    readonly height: number;
    readonly sha256: string;
    readonly provider?: string;
    readonly expectPending?: boolean;
    readonly thumbnail?: {
      readonly assetId: string;
      readonly storageKey: string;
      readonly mimeType: 'image/png' | 'image/webp';
      readonly sizeBytes: number;
      readonly width: number;
      readonly height: number;
      readonly sha256: string;
    };
    readonly version: StoredAssetVersionRecord;
  }): Promise<void> {
    await this.insertDesignAsset({
      assetId: input.assetId,
      projectId: input.projectId,
      uploadedBy: input.uploadedBy,
      storageKey: input.storageKey,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      width: input.width,
      height: input.height,
      sha256: input.sha256,
      kind: 'design-artifact',
      provider: input.provider,
      expectPending: input.expectPending,
      createdAt: input.version.createdAt,
    });

    if (input.thumbnail) {
      await this.insertDesignAsset({
        assetId: input.thumbnail.assetId,
        projectId: input.projectId,
        uploadedBy: input.uploadedBy,
        storageKey: input.thumbnail.storageKey,
        mimeType: input.thumbnail.mimeType,
        sizeBytes: input.thumbnail.sizeBytes,
        width: input.thumbnail.width,
        height: input.thumbnail.height,
        sha256: input.thumbnail.sha256,
        kind: 'design-artifact',
        provider: input.provider,
        createdAt: input.version.createdAt,
      });
    }

    await this.trx.insert(designAssetVersions).values({
      id: input.version.id,
      slotId: input.version.slotId,
      attemptId: input.version.attemptId,
      version: input.version.version,
      outputKind: input.version.outputKind,
      artifactAssetId: input.version.artifactAssetId,
      thumbnailAssetId: input.version.thumbnailAssetId,
      reviewState: input.version.reviewState,
      exportEligible: input.version.exportEligible,
      provenanceJson: input.version.provenance,
      createdAt: input.version.createdAt,
    });
  }

  async updateAssetVersionReview(input: {
    readonly assetVersionId: string;
    readonly reviewState: DesignReviewState;
    readonly exportEligible: boolean;
  }): Promise<void> {
    await this.trx
      .update(designAssetVersions)
      .set({
        reviewState: input.reviewState,
        exportEligible: input.exportEligible,
      })
      .where(eq(designAssetVersions.id, input.assetVersionId));
  }

  async insertReviewEvent(input: {
    readonly id: string;
    readonly slotId: string;
    readonly assetVersionId: string;
    readonly actorUserId: string;
    readonly decision: 'APPROVE' | 'REJECT';
    readonly slotRevisionBefore: number;
    readonly slotRevisionAfter: number;
    readonly createdAt: Date;
  }): Promise<void> {
    await this.trx.insert(designReviewEvents).values({
      id: input.id,
      slotId: input.slotId,
      assetVersionId: input.assetVersionId,
      actorUserId: input.actorUserId,
      decision: input.decision,
      slotRevisionBefore: input.slotRevisionBefore,
      slotRevisionAfter: input.slotRevisionAfter,
      createdAt: input.createdAt,
    });
  }

  async insertContentVersion(record: StoredContentVersionRecord): Promise<void> {
    await this.trx.insert(designContentVersions).values({
      id: record.id,
      generationId: record.generationId,
      version: record.version,
      source: record.source,
      locale: record.locale,
      platform: record.platform,
      objective: record.objective,
      headline: record.fields.headline,
      caption: record.fields.caption,
      cta: record.fields.cta,
      hashtagsJson: [...record.fields.hashtags],
      factIdsJson: [...record.factIds],
      promptDigest: record.promptDigest,
      invocationEvidenceJson: record.invocationEvidence
        ? (record.invocationEvidence as unknown as Record<string, unknown>)
        : null,
      createdBy: record.createdBy,
      createdAt: record.createdAt,
    });
  }
}

/**
 * PostgreSQL Drizzle implementation of DesignGenerationStore using candidate design_* tables
 * and Video-compatible Product/ProductProfile/Asset bridges.
 */
export class PostgresDesignGenerationStore
  extends SqlDesignGenerationQueries
  implements DesignGenerationStore
{
  constructor(
    private readonly database: RecutDatabase,
    private readonly analysisClaimScope?: {
      readonly jobId: string;
      readonly campaignId: string;
      readonly expectedAttempt?: number;
    },
    private readonly restrictClaimsToAnalysis = false,
    private readonly claimCampaignAllowlist?: readonly string[],
  ) {
    super(database, restrictClaimsToAnalysis, () => hasDesignCampaignSoftDeleteSchema(database), claimCampaignAllowlist);
  }

  async insertPendingDesignAsset(input: {
    readonly assetId: string;
    readonly projectId: string;
    readonly uploadedBy: string;
    readonly storageKey: string;
    readonly mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    readonly sizeBytes: number;
    readonly width: number;
    readonly height: number;
    readonly sha256: string;
    readonly kind: 'design-derivative' | 'design-artifact';
    readonly provider: string;
    readonly operationId?: string;
    readonly createdAt: Date;
  }): Promise<void> {
    await this.database.insert(assets).values({
      id: input.assetId,
      projectId: input.projectId,
      uploadedBy: input.uploadedBy,
      assetType: 'image',
      storageProvider: 'other',
      storageKey: input.storageKey,
      mimeType: input.mimeType,
      sizeBytes: BigInt(input.sizeBytes),
      width: input.width,
      height: input.height,
      checksum: input.sha256,
      status: 'pending',
      metadata: {
        provider: input.provider,
        kind: input.kind,
        ...(input.provider === 'cloudinary' ? { publicId: input.storageKey } : {}),
        ...(input.operationId ? { operationId: input.operationId } : {}),
      },
      createdAt: input.createdAt,
    });
  }

  async markPendingDesignAssetFailed(assetId: string): Promise<boolean> {
    const updated = await this.database
      .update(assets)
      .set({ status: 'failed' })
      .where(and(eq(assets.id, assetId), eq(assets.status, 'pending')))
      .returning({ id: assets.id });
    return updated.length > 0;
  }

  async deleteUnreferencedDesignAsset(assetId: string): Promise<void> {
    await this.database
      .delete(assets)
      .where(
        and(
          eq(assets.id, assetId),
          or(eq(assets.status, 'pending'), eq(assets.status, 'failed'), eq(assets.status, 'deleted')),
          sql`not exists (select 1 from ${productMedia} where ${productMedia.assetId} = ${assetId})`,
          sql`not exists (select 1 from ${designPinnedReferences} where ${designPinnedReferences.assetId} = ${assetId})`,
          sql`not exists (select 1 from ${designAssetVersions} where ${designAssetVersions.artifactAssetId} = ${assetId} or ${designAssetVersions.thumbnailAssetId} = ${assetId})`,
        ),
      );
  }

  async claimNextDueJob(
    now: Date,
    leaseToken: string,
    leaseExpiresAt: Date,
  ): Promise<StoredJobRecord | undefined> {
    const scope = this.analysisClaimScope;
    const allowlist = this.claimCampaignAllowlist;
    const allowlistFilter = allowlist && allowlist.length > 0
      ? sql`and ${inArray(designJobs.campaignId, [...allowlist])}`
      : sql``;
    const scopeFilter = scope ? sql`
      and ${designJobs.id} = ${scope.jobId} and ${designJobs.campaignId} = ${scope.campaignId}
      and ${designJobs.operation} = 'ANALYSIS' and ${designJobs.attempt} = ${scope.expectedAttempt ?? 0}
    ` : this.restrictClaimsToAnalysis ? sql`and ${designJobs.operation} = 'ANALYSIS' ${allowlistFilter}` : allowlistFilter;
    return this.database.transaction(async (trx) => {
      const selected = await trx.execute<{ id: string; operation: DesignJobOperation }>(sql`
        select id, operation
        from ${designJobs}
        where ${designJobs.state} = 'QUEUED'
          and (${designJobs.nextRunAt} is null or ${designJobs.nextRunAt} <= ${now})
          and ${designJobs.attempt} < ${designJobs.maxAttempts}
          ${scopeFilter}
        order by ${designJobs.createdAt} asc
        for update skip locked
        limit 1
      `);
      const picked = selected.rows[0];
      if (!picked) return undefined;

      const stage = initialStageForOperation(picked.operation);
      const [updated] = await trx
        .update(designJobs)
        .set({
          state: 'RUNNING',
          stage,
          attempt: sql`${designJobs.attempt} + 1`,
          revision: sql`${designJobs.revision} + 1`,
          leaseToken,
          leaseExpiresAt,
          startedAt: sql`coalesce(${designJobs.startedAt}, ${now})`,
          updatedAt: now,
          errorCode: null,
          errorMessage: null,
          errorRetryable: null,
        })
        .where(eq(designJobs.id, picked.id))
        .returning();

      return updated ? mapJobRow(updated) : undefined;
    });
  }

  async transaction<T>(work: (tx: DesignGenerationTransaction) => Promise<T>): Promise<T> {
    return this.database.transaction(async (trx) =>
      work(new SqlDesignGenerationTransaction(trx, () => hasDesignCampaignSoftDeleteSchema(this.database))));
  }
}
