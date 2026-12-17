import type {
  DesignAssetDto,
  DesignCampaignDto,
  DesignJobDto,
} from '../../../../api/design-generation';
import { pending, published } from './asset-access';
import { SEMANTIC_ROLE_CATALOG } from '../../model/planner';
import { getCreativeThemeById } from '../../model/theme-registry';
import type {
  AssetGenerationStatus,
  CampaignAsset,
  CampaignGenerationStatus,
  CampaignInputSnapshot,
  DesignProductProfile,
  DerivedGenerationProgress,
  SemanticAssetRoleId,
} from '../../model/types';

export interface LiveArtifactViewState {
  readonly objectUrl?: string;
  readonly loading?: boolean;
  readonly error?: string;
}

function mapWireAssetStatus(state: DesignAssetDto['jobState']): AssetGenerationStatus {
  switch (state) {
    case 'QUEUED':
      return 'queued';
    case 'RUNNING':
    case 'VERIFYING':
      return 'generating';
    case 'READY':
    case 'REVIEW_REQUIRED':
      return 'completed';
    case 'CANCELLED':
      return 'cancelled';
    case 'FAILED_RETRYABLE':
    case 'FAILED_FINAL':
      return 'failed';
  }
}

function resolveRoleLabel(role: SemanticAssetRoleId): { title: string; shortLabel: string; description: string } {
  if (role === 'alternate-hero') {
    return {
      title: 'Ảnh chủ đạo thay thế',
      shortLabel: 'Alternate Hero',
      description: 'Biến thể ảnh chủ đạo thay thế khi thiếu ảnh bao bì được xác minh.',
    };
  }
  const meta = SEMANTIC_ROLE_CATALOG[role];
  return {
    title: meta.title,
    shortLabel: meta.shortLabel,
    description: meta.description,
  };
}

/**
 * Projects backend `DesignCampaign` + `DesignJob` + loaded artifact URLs into the existing
 * `CampaignAsset[]` gallery model while preserving honest `SIMULATED` vs `LIVE` provenance
 * and `reviewState: PENDING` / `exportEligible: false` semantics.
 */
export function mapLiveDeliveryToAssets(input: {
  readonly campaign: DesignCampaignDto | null;
  readonly job: DesignJobDto | null;
  readonly artifactStates: Readonly<Record<string, LiveArtifactViewState>>;
  readonly isSimulated: boolean;
}): CampaignAsset[] {
  const delivery = input.campaign?.generation;
  if (!delivery) return [];

  const workBySlot = new Map(
    (input.job?.assets ?? []).map(item => [item.slotId, item]),
  );

  return delivery.assets.map((asset) => {
    const work = workBySlot.get(asset.id);
    const effectiveState = asset.jobState;
    const mappedStatus = mapWireAssetStatus(effectiveState);
    const version = published(asset) ?? pending(asset);
    const artifact = version?.artifact;
    const artState = artifact ? input.artifactStates[artifact.id] : undefined;
    const status: AssetGenerationStatus =
      artState?.error ? 'failed' : version ? 'completed' : mappedStatus;
    const roleMeta = resolveRoleLabel(asset.effectiveRole);
    const isFallback = asset.requestedRole !== asset.effectiveRole;

    const provenanceLabel = input.isSimulated
      ? 'Ảnh mô phỏng'
      : 'Kết quả từ máy chủ';

    const reviewPendingNote = version?.reviewState === 'PENDING'
      ? `${provenanceLabel} · Chờ duyệt, chưa thể xuất.`
      : provenanceLabel;

    return {
      id: asset.id,
      specId: asset.id,
      roleId: asset.effectiveRole,
      title: roleMeta.title,
      shortLabel: isFallback ? `${roleMeta.shortLabel} (thay ${asset.requestedRole})` : roleMeta.shortLabel,
      description: roleMeta.description,
      status,
      imageUrl: status === 'completed' ? (artState?.objectUrl ?? null) : null,
      fixtureOrigin: 'server',
      placeholderNote: reviewPendingNote,
      width: artifact?.width ?? 1024,
      height: artifact?.height ?? 1024,
      format: artifact?.mime === 'image/webp' ? 'WebP' : 'PNG',
      // Unreviewed outputs are never automatically export-eligible.
      includedInExport: Boolean(published(asset)),
      generationCount: Math.max(version?.version ?? 0, work?.attempt ?? 0),
      lastGeneratedAt: version?.createdAt,
      errorMessage: artState?.error ?? (work?.error ? 'Chưa tạo được ảnh này.' : undefined),
      simulationNote: input.isSimulated
        ? 'SIMULATED · Chưa chạy trên GPU thật.'
        : undefined,
      isFallback,
      fallbackReason: isFallback
        ? 'Thiếu ảnh bao bì được xác minh; đã xác nhận chuyển sang Alternate Hero.'
        : undefined,
    };
  });
}

/**
 * Projects real backend job progress counts without fabricating GPU sampling percentages.
 */
export function mapLiveJobProgress(
  job: DesignJobDto | null,
  assets: readonly CampaignAsset[],
): DerivedGenerationProgress {
  const total = job?.progress?.total ?? assets.length;
  const completed = job?.progress ? job.progress.ready + job.progress.reviewRequired : assets.filter(a => a.status === 'completed').length;
  const failed = job?.progress?.failed ?? assets.filter(a => a.status === 'failed').length;
  const cancelled = job?.progress?.cancelled ?? assets.filter(a => a.status === 'cancelled').length;
  const pending = job?.progress?.pending ?? assets.filter(a => a.status === 'queued' || a.status === 'generating').length;
  const generating = assets.filter(a => a.status === 'generating').length;
  const queued = Math.max(0, pending - generating);
  const settled = completed + failed + cancelled;
  const percent = total > 0 ? Math.round((settled / total) * 100) : 0;

  let status: CampaignGenerationStatus = 'idle';
  if (job) {
    if (job.state === 'QUEUED') status = 'queued';
    else if (job.state === 'RUNNING' || job.state === 'CANCEL_PENDING') status = 'generating';
    else if (job.state === 'CANCELLED') status = 'cancelled';
    else if (job.state === 'FAILED_FINAL' || job.state === 'FAILED_RETRYABLE') {
      status = completed > 0 ? 'partial' : 'failed';
    } else if (job.state === 'SUCCEEDED') {
      status = failed > 0 || cancelled > 0 ? 'partial' : 'completed';
    }
  } else if (total > 0) {
    status = completed === total ? 'completed' : completed > 0 ? 'partial' : 'queued';
  }

  return { total, completed, failed, generating, queued, cancelled, settled, percent, status };
}

export function mapLiveCampaignSnapshot(
  campaign: DesignCampaignDto | null,
  product: DesignProductProfile,
  assets: readonly CampaignAsset[],
): CampaignInputSnapshot | null {
  const delivery = campaign?.generation;
  if (!delivery || !campaign) return null;
  const theme = getCreativeThemeById(delivery.settings.themeId);
  const presetCount = delivery.assets.length <= 1 ? 1 : delivery.assets.length <= 3 ? 3 : 5;

  return {
    snapshotId: delivery.id,
    capturedAt: campaign.draft.profile?.confirmedAt ?? new Date().toISOString(),
    fingerprint: `${delivery.id}:${delivery.revision}`,
    campaignName: delivery.title,
    isCustomTitle: true,
    product,
    isKnownDemoProduct: false,
    primaryReferenceId: campaign.draft.primaryMediaId,
    primaryReferenceUrl: null,
    referenceIds: [...campaign.draft.referenceIds],
    referenceCount: campaign.draft.referenceIds.length,
    themeId: delivery.settings.themeId,
    themeDisplayName: theme.displayName,
    collectionSize: presetCount,
    dimensions: { width: 1024, height: 1024 },
    includeMarketingContent: delivery.settings.includeContent,
    plannedAssets: assets.map(a => ({
      id: a.id,
      roleId: a.roleId,
      title: a.title,
      shortLabel: a.shortLabel,
      description: a.description,
      isFallback: a.isFallback,
      fallbackReason: a.fallbackReason,
    })),
  };
}
