import { useCallback, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { normalizeUnknownError } from '@/api/errors';
import { validateReferenceFile } from '../model/planner';
import type {
  CampaignAsset,
  CampaignInputSnapshot,
  CreativeThemeId,
  DerivedGenerationProgress,
  DesignProductProfile,
  ProductReference,
} from '../model/types';
import {
  isDesignBackendMode,
  readPersistedLiveDesignIds,
  writePersistedLiveDesignIds,
  type PersistedLiveDesignIds,
} from '../services/live/mode-config';
import {
  mapLiveCampaignSnapshot,
  mapLiveDeliveryToAssets,
  mapLiveJobProgress,
} from '../services/live/response-mapper';
import {
  confirmLiveBaselineProduct,
  ensureLiveProjectAndCampaign,
  normalizeRequestedWireRoles,
  submitLiveGeneration,
  syncLiveDirectionDraft,
  uploadLiveProductFile,
  type RequestedWireRole,
} from '../services/live/workflow-actions';
import { useDesignArtifacts } from './use-design-artifacts';
import { makeDesignIdempotencyKey, useDesignGenerationJob } from './use-design-generation-job';

export interface UseDesignLiveControllerInput {
  readonly product: DesignProductProfile;
  readonly selectedThemeId: CreativeThemeId;
  readonly requestedRoles: readonly RequestedWireRole[];
  readonly customTitle: string | null;
  readonly onServerMediaSynced?: (refs: ProductReference[]) => void;
}

export function useDesignLiveController(input: UseDesignLiveControllerInput) {
  const enabled = isDesignBackendMode();
  const queryClient = useQueryClient();

  const [ids, setIds] = useState<PersistedLiveDesignIds>(() =>
    enabled
      ? readPersistedLiveDesignIds()
      : { projectId: null, campaignId: null, activeJobId: null, activeGenerationId: null },
  );
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [packagingFallbackAccepted, setPackagingFallbackAccepted] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  const pendingGenerateKeyRef = useRef<{ signature: string; key: string } | null>(null);

  const updateIds = useCallback((next: Partial<PersistedLiveDesignIds>) => {
    setIds((prev) => {
      const merged: PersistedLiveDesignIds = { ...prev, ...next };
      writePersistedLiveDesignIds(merged);
      return merged;
    });
  }, []);

  const {
    campaign,
    job,
    isHydrating,
    isPollingError,
    cancelling,
    cancelActiveJob,
    resetProgressSync,
  } = useDesignGenerationJob({ enabled, ids, updateIds, onError: setLiveError });

  const { artifactStates, uploadedServerRefs, setUploadedServerRefs, trackRefObjectUrl } =
    useDesignArtifacts({ enabled, campaign, onServerMediaSynced: input.onServerMediaSynced });

  const uploadFiles = useCallback(async (files: File[]) => {
    const validFiles: File[] = [];
    const rejected: string[] = [];
    for (const file of files) {
      const check = validateReferenceFile(file, uploadedServerRefs);
      if (!check.valid) rejected.push(check.reason ?? `Không thể thêm ảnh "${file.name}".`);
      else validFiles.push(file);
    }
    if (validFiles.length === 0) {
      setUploadErrors(rejected);
      return { added: [] as ProductReference[], rejected };
    }

    setLiveError(null);
    setUploadingCount(c => c + validFiles.length);
    const added: ProductReference[] = [];
    try {
      const ensured = await ensureLiveProjectAndCampaign({
        existingProjectId: ids.projectId,
        product: input.product,
      });
      updateIds({ projectId: ensured.projectId, campaignId: ensured.campaign.draft.id });
      queryClient.setQueryData(['design-generation', 'campaign', ensured.projectId, null], ensured.campaign);
      const baseCount = uploadedServerRefs.length;
      for (let i = 0; i < validFiles.length; i++) {
        const file = validFiles[i]!;
        try {
          const item = await uploadLiveProductFile({ projectId: ensured.projectId, file, isFirst: baseCount === 0 && i === 0 });
          const previewUrl = URL.createObjectURL(file);
          trackRefObjectUrl(previewUrl);
          added.push({
            id: item.id, name: item.originalFilename || file.name, role: 'unclassified',
            imageUrl: previewUrl, isPrimary: baseCount === 0 && i === 0, source: 'upload',
            fileName: item.originalFilename || file.name, fileSizeBytes: item.sizeBytes,
            mimeType: item.mediaType, addedAt: item.createdAt,
          });
        } catch (err) {
          const n = normalizeUnknownError(err);
          rejected.push(`"${file.name}": ${n.message || n.code}`);
        } finally {
          setUploadingCount(c => Math.max(0, c - 1));
        }
      }
      if (added.length > 0) {
        const nextRefs = [...uploadedServerRefs, ...added];
        setUploadedServerRefs(nextRefs);
        input.onServerMediaSynced?.(nextRefs);
      }
      setUploadErrors(rejected);
      return { added, rejected };
    } catch (err) {
      setUploadingCount(0);
      const message = normalizeUnknownError(err).message || 'Không thể khởi tạo chiến dịch trên máy chủ.';
      setLiveError(message);
      setUploadErrors([...rejected, message]);
      return { added, rejected: [...rejected, message] };
    }
  }, [ids.projectId, input, queryClient, setUploadedServerRefs, trackRefObjectUrl, updateIds, uploadedServerRefs]);

  const confirmProduct = useCallback(async (references: readonly ProductReference[]): Promise<boolean> => {
    if (uploadingCount > 0) {
      setLiveError('Vui lòng chờ tải lên hoàn tất trước khi xác nhận.');
      return false;
    }
    const serverRefs = references.filter(r => r.source === 'upload');
    const primary = serverRefs.find(r => r.isPrimary) ?? serverRefs[0];
    if (!primary) {
      setLiveError('Vui lòng tải lên ít nhất một ảnh sản phẩm thật trước khi xác nhận.');
      return false;
    }
    setConfirming(true);
    setLiveError(null);
    try {
      const ensured = await ensureLiveProjectAndCampaign({
        existingProjectId: ids.projectId,
        product: input.product,
      });
      const confirmed = await confirmLiveBaselineProduct({
        projectId: ensured.projectId,
        campaign: ensured.campaign,
        product: input.product,
        referenceIds: serverRefs.map(r => r.id),
        primaryMediaId: primary.id,
        title: input.customTitle ?? undefined,
      });
      updateIds({ projectId: ensured.projectId, campaignId: confirmed.draft.id });
      queryClient.setQueryData(
        ['design-generation', 'campaign', ensured.projectId, ids.activeGenerationId],
        confirmed,
      );
      return true;
    } catch (err) {
      setLiveError(normalizeUnknownError(err).message);
      return false;
    } finally {
      setConfirming(false);
    }
  }, [uploadingCount, ids.projectId, ids.activeGenerationId, input.product, input.customTitle, queryClient, updateIds]);

  const syncDirection = useCallback(async (themeId: CreativeThemeId, roles: readonly RequestedWireRole[]) => {
    if (!ids.projectId || !campaign) return;
    try {
      const refreshed = await syncLiveDirectionDraft({
        projectId: ids.projectId,
        campaign,
        themeId,
        requestedRoles: roles,
        title: input.customTitle ?? undefined,
      });
      queryClient.setQueryData(
        ['design-generation', 'campaign', ids.projectId, ids.activeGenerationId],
        refreshed,
      );
    } catch (err) {
      setLiveError(normalizeUnknownError(err).message);
    }
  }, [ids.projectId, ids.activeGenerationId, campaign, input.customTitle, queryClient]);

  const normalizedRoles = useMemo(() => normalizeRequestedWireRoles(input.requestedRoles), [input.requestedRoles]);
  const hasIneligibleSelected = useMemo(
    () => Boolean(campaign?.eligibility.assignments.some(a => normalizedRoles.includes(a.requestedRole) && a.status === 'INELIGIBLE')),
    [campaign, normalizedRoles],
  );
  const needsPackagingFallback = useMemo(
    () => Boolean(campaign?.eligibility.assignments.some(a => normalizedRoles.includes(a.requestedRole) && a.requestedRole === 'packaging' && a.status === 'FALLBACK')),
    [campaign, normalizedRoles],
  );
  const canGenerate = Boolean(
    campaign && !submitting && uploadingCount === 0 && !hasIneligibleSelected && (!needsPackagingFallback || packagingFallbackAccepted),
  );

  const generateCampaign = useCallback(async (): Promise<boolean> => {
    if (submitting || uploadingCount > 0 || !ids.projectId || !campaign) return false;
    if (hasIneligibleSelected) {
      setLiveError('Bộ ảnh đang chọn chứa vai trò không đủ điều kiện (ví dụ thiếu ảnh Texture). Vui lòng điều chỉnh danh sách vai trò.');
      return false;
    }
    if (needsPackagingFallback && !packagingFallbackAccepted) {
      setLiveError('Vui lòng xác nhận chuyển Packaging sang Alternate Hero trước khi tạo ảnh.');
      return false;
    }
    const signature = `${campaign.draft.id}:${campaign.draft.revision}:${input.selectedThemeId}:${normalizedRoles.join(',')}:${packagingFallbackAccepted}`;
    if (!pendingGenerateKeyRef.current || pendingGenerateKeyRef.current.signature !== signature) {
      pendingGenerateKeyRef.current = { signature, key: makeDesignIdempotencyKey('gen') };
    }
    setSubmitting(true);
    setLiveError(null);
    try {
      const { accepted, refreshedCampaign } = await submitLiveGeneration({
        projectId: ids.projectId,
        campaign,
        themeId: input.selectedThemeId,
        requestedRoles: normalizedRoles,
        acceptedFallbackRoles: needsPackagingFallback ? ['packaging'] : [],
        idempotencyKey: pendingGenerateKeyRef.current.key,
        title: input.customTitle ?? undefined,
      });
      pendingGenerateKeyRef.current = null;
      resetProgressSync();
      updateIds({
        campaignId: accepted.campaignId,
        activeJobId: accepted.jobId,
        activeGenerationId: accepted.generationId ?? null,
      });
      queryClient.setQueryData(
        ['design-generation', 'campaign', ids.projectId, accepted.generationId ?? null],
        refreshedCampaign,
      );
      return true;
    } catch (err) {
      setLiveError(normalizeUnknownError(err).message);
      return false;
    } finally {
      setSubmitting(false);
    }
  }, [submitting, uploadingCount, ids.projectId, campaign, hasIneligibleSelected, needsPackagingFallback, packagingFallbackAccepted, input.selectedThemeId, input.customTitle, normalizedRoles, queryClient, resetProgressSync, updateIds]);

  const liveAssets: CampaignAsset[] = useMemo(
    () => mapLiveDeliveryToAssets({ campaign, job, artifactStates, isSimulated: job?.simulated ?? false }),
    [campaign, job, artifactStates],
  );
  const liveProgress: DerivedGenerationProgress = useMemo(
    () => mapLiveJobProgress(job, liveAssets),
    [job, liveAssets],
  );
  const liveSnapshot: CampaignInputSnapshot | null = useMemo(
    () => mapLiveCampaignSnapshot(campaign, input.product, liveAssets),
    [campaign, input.product, liveAssets],
  );

  return {
    isBackendMode: enabled,
    isHydrating,
    ids,
    campaign,
    job,
    isSimulatedRun: job?.simulated ?? false,
    uploadingCount,
    uploadErrors,
    confirming,
    submitting,
    cancelling,
    packagingFallbackAccepted,
    setPackagingFallbackAccepted,
    canGenerate,
    liveError,
    dismissLiveError: () => setLiveError(null),
    liveAssets,
    liveProgress,
    liveSnapshot,
    isPollingError,
    uploadFiles,
    confirmProduct,
    syncDirection,
    generateCampaign,
    cancelActiveJob,
  };
}
