import type {
  DesignAnalysis,
  DesignApprovedFactItem,
  DesignApprovedProfile,
  DesignAttemptState,
  DesignBaseProduct,
  DesignCampaignPlan,
  DesignCampaignState,
  DesignContentStatus,
  DesignCopyFields,
  DesignCreativeContext,
  DesignEffectiveRole,
  DesignFactCandidate,
  DesignFactField,
  DesignInvocationEvidence,
  DesignJobOperation,
  DesignJobStage,
  DesignJobState,
  DesignOutcome,
  DesignProductFacts,
  DesignRequestedRole,
  DesignReviewState,
  DesignSettings,
  DesignSlotState,
  ImageGenerationSpec,
  PrivateReferenceMetadata,
} from '../../domain/model';
import type {
  ProductIntelligenceConsistencyReport,
  ProductIntelligenceSchemaVersion,
  ProductIntelligenceV2,
} from '../../domain/product-intelligence';

export interface ProductIntelligenceConfirmationTrace {
  readonly schemaVersion: ProductIntelligenceSchemaVersion;
  readonly analysisId: string;
  readonly intelligence: ProductIntelligenceV2 | null;
  readonly consistency: ProductIntelligenceConsistencyReport | null;
}

export interface StoredCampaignRecord {
  readonly id: string;
  readonly projectId: string;
  readonly productId: string;
  readonly ownerUserId: string;
  readonly revision: number;
  readonly state: DesignCampaignState;
  readonly title: string;
  readonly referenceIds: readonly string[];
  readonly primaryMediaId: string | null;
  readonly settings: DesignSettings;
  readonly approvedProfileId: string | null;
  readonly approvedVisualProfileId: string | null;
  readonly identityDigest: string;
  readonly deletedAt?: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface StoredAnalysisRecord extends DesignAnalysis {
  readonly campaignId: string;
  readonly privateReferences: readonly PrivateReferenceMetadata[];
  readonly invocationEvidence: DesignInvocationEvidence;
  readonly intelligence?: ProductIntelligenceV2 | null;
  readonly createdAt: Date;
}

export interface StoredVisualProfileRecord {
  readonly id: string;
  readonly campaignId: string;
  readonly analysisId: string;
  readonly productProfileVersionId: string;
  readonly profileVersionNo: number;
  readonly decisions: readonly Record<string, unknown>[];
  readonly visualFacts: readonly DesignApprovedFactItem[];
  readonly approvedFacts: readonly DesignApprovedFactItem[];
  readonly confirmedBy: string;
  readonly confirmedAt: Date;
  readonly createdAt: Date;
}

export interface StoredPinnedReferenceRecord {
  readonly id: string;
  readonly scopeKind: 'ANALYSIS' | 'GENERATION';
  readonly scopeId: string;
  readonly ordinal: number;
  readonly mediaId: string;
  readonly assetId: string;
  readonly sourceSha256: string;
  readonly derivativeSha256: string;
  readonly mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
  readonly isPrimary: boolean;
  readonly storageKey: string;
  readonly createdAt: Date;
}

export interface StoredGenerationRecord {
  readonly id: string;
  readonly campaignId: string;
  readonly generationNo: number;
  readonly revision: number;
  readonly title: string;
  readonly settings: DesignSettings;
  readonly frozenContext: DesignCreativeContext;
  readonly snapshotDigest: string;
  readonly plan: DesignCampaignPlan | null;
  readonly planDigest: string | null;
  readonly eligibilityDigest: string;
  readonly acceptedFallbacks: readonly DesignRequestedRole[];
  readonly initialOutcome: DesignOutcome | null;
  readonly contentStatus: DesignContentStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface StoredSlotRecord {
  readonly id: string;
  readonly generationId: string;
  readonly ordinal: number;
  readonly requestedRole: DesignRequestedRole;
  readonly effectiveRole: DesignEffectiveRole;
  readonly revision: number;
  readonly jobState: DesignSlotState;
  readonly currentVersionId: string | null;
  readonly candidateVersionId: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface StoredJobRecord {
  readonly id: string;
  readonly campaignId: string;
  readonly generationId: string | null;
  readonly slotId: string | null;
  readonly operation: DesignJobOperation;
  readonly state: DesignJobState;
  readonly stage: DesignJobStage | null;
  readonly attempt: number;
  readonly maxAttempts: number;
  readonly revision: number;
  readonly simulated: boolean;
  readonly leaseToken: string | null;
  readonly leaseExpiresAt: Date | null;
  readonly nextRunAt: Date | null;
  readonly resultAnalysisId: string | null;
  readonly resultVersionId: string | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly errorRetryable: boolean | null;
  readonly requestId: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly startedAt: Date | null;
  readonly completedAt: Date | null;
}

export interface StoredAttemptRecord {
  readonly id: string;
  readonly slotId: string;
  readonly jobId: string;
  readonly attemptNo: number;
  readonly state: DesignAttemptState;
  readonly specDigest: string | null;
  readonly requestDigest: string | null;
  readonly compiledSpec: ImageGenerationSpec | null;
  readonly workerEpoch: string | null;
  readonly workerRemoteId: string | null;
  readonly stagedRefs: readonly Record<string, unknown>[] | null;
  readonly receiptExpiresAt: Date | null;
  readonly downloadExpiresAt: Date | null;
  readonly leaseToken: string | null;
  readonly leaseExpiresAt: Date | null;
  readonly provenance: Record<string, unknown> | null;
  readonly errorCode: string | null;
  readonly errorRetryable: boolean | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface StoredAssetVersionRecord {
  readonly id: string;
  readonly slotId: string;
  readonly attemptId: string;
  readonly version: number;
  readonly outputKind: 'IMAGE' | 'THUMBNAIL';
  readonly artifactAssetId: string;
  readonly thumbnailAssetId: string | null;
  readonly reviewState: DesignReviewState;
  readonly exportEligible: boolean;
  readonly provenance: Record<string, unknown>;
  readonly createdAt: Date;
}

export interface StoredContentVersionRecord {
  readonly id: string;
  readonly generationId: string;
  readonly version: number;
  readonly source: 'MODEL' | 'USER';
  readonly locale: 'vi-VN';
  readonly platform: 'instagram';
  readonly objective: 'awareness' | 'consideration';
  readonly fields: DesignCopyFields;
  readonly factIds: readonly string[];
  readonly promptDigest: string | null;
  readonly invocationEvidence: DesignInvocationEvidence | null;
  readonly createdBy: string | null;
  readonly createdAt: Date;
}

export interface StoredIdempotencyRecord {
  readonly id: string;
  readonly ownerUserId: string;
  readonly operation: string;
  readonly targetId: string;
  readonly idempotencyKey: string;
  readonly requestDigest: string;
  readonly responseStatus: number;
  readonly responseBody: unknown;
  readonly locationHeader: string | null;
  readonly createdAt: Date;
}

export interface DesignStoredAssetMeta {
  readonly id: string;
  readonly mimeType: 'image/png' | 'image/webp';
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
}

export interface OwnedDesignArtifactRecord {
  readonly assetId: string;
  readonly versionId: string;
  readonly slotId: string;
  readonly generationId: string;
  readonly campaignId: string;
  readonly storageKey: string;
  readonly mimeType: 'image/png' | 'image/webp';
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly width: number;
  readonly height: number;
  readonly reviewState: DesignReviewState;
  readonly assetStatus: string;
  readonly effectiveRole: DesignEffectiveRole;
  readonly version: number;
}

export interface AssetVersionExportContext {
  readonly version: StoredAssetVersionRecord;
  readonly slotId: string;
  readonly requestedRole: DesignRequestedRole;
  readonly effectiveRole: DesignEffectiveRole;
  readonly generationId: string;
  readonly campaignId: string;
  readonly ownerUserId: string;
  readonly assetMeta: DesignStoredAssetMeta;
  readonly assetStatus: string;
}

export interface ContentVersionExportContext {
  readonly content: StoredContentVersionRecord;
  readonly campaignId: string;
  readonly ownerUserId: string;
}

export interface DesignGenerationTransaction {
  lockOwnedProject(ownerUserId: string, projectId: string): Promise<{ readonly id: string } | undefined>;
  findCampaignByProject(ownerUserId: string, projectId: string): Promise<StoredCampaignRecord | undefined>;
  findOwnedCampaign(ownerUserId: string, campaignId: string): Promise<StoredCampaignRecord | undefined>;
  lockOwnedCampaign(ownerUserId: string, campaignId: string): Promise<StoredCampaignRecord | undefined>;
  findOwnedProduct(ownerUserId: string, projectId: string): Promise<DesignBaseProduct | undefined>;
  findIdempotencyKey(
    ownerUserId: string,
    operation: string,
    targetId: string,
    idempotencyKey: string,
  ): Promise<StoredIdempotencyRecord | undefined>;
  recordIdempotencyKey(record: Omit<StoredIdempotencyRecord, 'createdAt'> & { readonly createdAt: Date }): Promise<void>;

  insertCampaign(campaign: StoredCampaignRecord): Promise<void>;
  updateCampaignDraft(input: {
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
  }): Promise<boolean>;

  insertAnalysis(record: {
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
  }): Promise<void>;
  findAnalysisById(campaignId: string, analysisId: string): Promise<StoredAnalysisRecord | undefined>;
  findVisualProfileById(visualProfileId: string): Promise<StoredVisualProfileRecord | undefined>;
  findApprovedProfileById(profileId: string): Promise<DesignApprovedProfile | undefined>;

  insertDesignAsset(input: {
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
  }): Promise<void>;
  insertPinnedReferences(records: readonly StoredPinnedReferenceRecord[]): Promise<void>;

  createApprovedProfileAndVisualProfile(input: {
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
  }): Promise<{ readonly profileVersionNo: number }>;

  nextGenerationNo(campaignId: string): Promise<number>;
  insertGeneration(record: StoredGenerationRecord): Promise<void>;
  findGenerationById(campaignId: string, generationId: string): Promise<StoredGenerationRecord | undefined>;
  findOwnedGeneration(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
  ): Promise<StoredGenerationRecord | undefined>;
  lockGeneration(generationId: string): Promise<StoredGenerationRecord | undefined>;
  updateGenerationPlan(input: {
    readonly generationId: string;
    readonly plan: DesignCampaignPlan;
    readonly planDigest: string;
    readonly updatedAt: Date;
  }): Promise<void>;
  updateGenerationOutcome(input: {
    readonly generationId: string;
    readonly initialOutcome: DesignOutcome | null;
    readonly contentStatus: DesignContentStatus;
    readonly updatedAt: Date;
  }): Promise<void>;

  insertSlots(slots: readonly StoredSlotRecord[]): Promise<void>;
  findSlotById(slotId: string): Promise<StoredSlotRecord | undefined>;
  listSlotsByGeneration(generationId: string): Promise<readonly StoredSlotRecord[]>;
  lockOwnedSlot(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    slotId: string,
  ): Promise<StoredSlotRecord | undefined>;
  updateSlotState(input: {
    readonly slotId: string;
    readonly expectedRevision: number;
    readonly jobState: DesignSlotState;
    readonly currentVersionId?: string | null;
    readonly candidateVersionId?: string | null;
    readonly updatedAt: Date;
  }): Promise<boolean>;

  insertJob(job: StoredJobRecord): Promise<void | { simulated: boolean }>;
  lockJob(jobId: string): Promise<StoredJobRecord | undefined>;
  lockOwnedJob(ownerUserId: string, jobId: string): Promise<StoredJobRecord | undefined>;
  findActiveJobs(campaignId: string): Promise<readonly StoredJobRecord[]>;
  transitionJobState(input: {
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
  }): Promise<boolean>;

  insertAttempt(attempt: StoredAttemptRecord): Promise<void>;
  lockAttempt?(attemptId: string): Promise<StoredAttemptRecord | undefined>;
  listAttemptsBySlot(slotId: string): Promise<readonly StoredAttemptRecord[]>;
  listAttemptsByJob(jobId: string): Promise<readonly StoredAttemptRecord[]>;
  findAttemptById?(attemptId: string): Promise<StoredAttemptRecord | undefined>;
  findAssetVersionByAttemptId?(attemptId: string): Promise<StoredAssetVersionRecord | undefined>;
  insertPendingDesignAsset?(input: {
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
  }): Promise<void>;
  markPendingDesignAssetFailed?(assetId: string): Promise<boolean>;
  deleteUnreferencedDesignAsset?(assetId: string): Promise<void>;
  findAssetStatusById?(assetId: string): Promise<string | undefined>;
  listAssetVersionsBySlot(slotId: string): Promise<readonly StoredAssetVersionRecord[]>;
  findAssetVersionForSlot(slotId: string, versionId: string): Promise<StoredAssetVersionRecord | undefined>;
  findAssetsByIds(assetIds: readonly string[]): Promise<ReadonlyMap<string, DesignStoredAssetMeta>>;
  nextAssetVersionNo(slotId: string): Promise<number>;
  findLatestContentVersion(generationId: string): Promise<StoredContentVersionRecord | undefined>;
  listContentVersions(generationId: string): Promise<readonly StoredContentVersionRecord[]>;
  findContentVersionById(
    generationId: string,
    versionId: string,
  ): Promise<StoredContentVersionRecord | undefined>;
  nextContentVersionNo(generationId: string): Promise<number>;
  updateAttemptState(input: {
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
  }): Promise<void>;

  insertAssetAndVersion(input: {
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
  }): Promise<void>;
  updateAssetVersionReview(input: {
    readonly assetVersionId: string;
    readonly reviewState: DesignReviewState;
    readonly exportEligible: boolean;
  }): Promise<void>;
  insertReviewEvent(input: {
    readonly id: string;
    readonly slotId: string;
    readonly assetVersionId: string;
    readonly actorUserId: string;
    readonly decision: 'APPROVE' | 'REJECT';
    readonly slotRevisionBefore: number;
    readonly slotRevisionAfter: number;
    readonly createdAt: Date;
  }): Promise<void>;

  insertContentVersion(record: StoredContentVersionRecord): Promise<void>;
}

/**
 * Persistence contract for Design Generation. Implementations live in adapters/outbound/persistence/.
 */
export interface DesignGenerationStore {
  findCampaignByProject(ownerUserId: string, projectId: string): Promise<StoredCampaignRecord | undefined>;
  findOwnedCampaign(ownerUserId: string, campaignId: string): Promise<StoredCampaignRecord | undefined>;
  findCampaignById(campaignId: string): Promise<StoredCampaignRecord | undefined>;
  findOwnedProduct(ownerUserId: string, projectId: string): Promise<DesignBaseProduct | undefined>;
  findProductByProject(projectId: string): Promise<DesignBaseProduct | undefined>;
  findAnalysisById(campaignId: string, analysisId: string): Promise<StoredAnalysisRecord | undefined>;
  findLatestAnalysisForCampaign(campaignId: string): Promise<StoredAnalysisRecord | undefined>;
  findVisualProfileById(visualProfileId: string): Promise<StoredVisualProfileRecord | undefined>;
  findApprovedProfileById(profileId: string): Promise<DesignApprovedProfile | undefined>;
  listPinnedReferences(
    scopeKind: 'ANALYSIS' | 'GENERATION',
    scopeId: string,
  ): Promise<readonly StoredPinnedReferenceRecord[]>;
  findGenerationById(campaignId: string, generationId: string): Promise<StoredGenerationRecord | undefined>;
  findLatestGenerationForCampaign(campaignId: string): Promise<StoredGenerationRecord | undefined>;
  findSlotById(slotId: string): Promise<StoredSlotRecord | undefined>;
  listSlotsByGeneration(generationId: string): Promise<readonly StoredSlotRecord[]>;
  listAssetVersionsBySlot(slotId: string): Promise<readonly StoredAssetVersionRecord[]>;
  findAssetsByIds(assetIds: readonly string[]): Promise<ReadonlyMap<string, DesignStoredAssetMeta>>;
  findAssetVersionById(versionId: string): Promise<StoredAssetVersionRecord | undefined>;
  findAssetVersionWithContext(versionId: string): Promise<AssetVersionExportContext | undefined>;
  listAttemptsBySlot(slotId: string): Promise<readonly StoredAttemptRecord[]>;
  listAttemptsByJob(jobId: string): Promise<readonly StoredAttemptRecord[]>;
  findAttemptById?(attemptId: string): Promise<StoredAttemptRecord | undefined>;
  findAssetVersionByAttemptId?(attemptId: string): Promise<StoredAssetVersionRecord | undefined>;
  insertPendingDesignAsset?(input: {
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
  }): Promise<void>;
  markPendingDesignAssetFailed?(assetId: string): Promise<boolean>;
  deleteUnreferencedDesignAsset?(assetId: string): Promise<void>;
  findAssetStatusById?(assetId: string): Promise<string | undefined>;
  findLatestContentVersion(generationId: string): Promise<StoredContentVersionRecord | undefined>;
  listContentVersions(generationId: string): Promise<readonly StoredContentVersionRecord[]>;
  findContentVersionById(
    generationId: string,
    versionId: string,
  ): Promise<StoredContentVersionRecord | undefined>;
  findContentVersionWithContext(versionId: string): Promise<ContentVersionExportContext | undefined>;
  findOwnedJob(ownerUserId: string, jobId: string): Promise<StoredJobRecord | undefined>;
  findJobById(jobId: string): Promise<StoredJobRecord | undefined>;
  findLatestAnalysisJob(campaignId: string): Promise<StoredJobRecord | undefined>;
  findPrimaryJobForGeneration(generationId: string): Promise<StoredJobRecord | undefined>;
  findActiveJobs(campaignId: string): Promise<readonly StoredJobRecord[]>;
  findActiveJobIds(campaignId: string): Promise<readonly string[]>;
  claimNextDueJob(now: Date, leaseToken: string, leaseExpiresAt: Date): Promise<StoredJobRecord | undefined>;
  listExpiredLeasedJobs(now: Date): Promise<readonly StoredJobRecord[]>;
  findOwnedDesignArtifact(
    ownerUserId: string,
    artifactId: string,
  ): Promise<OwnedDesignArtifactRecord | undefined>;
  transaction<T>(work: (tx: DesignGenerationTransaction) => Promise<T>): Promise<T>;
}
