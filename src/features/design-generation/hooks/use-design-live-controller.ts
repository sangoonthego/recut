import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelDesignJob,
  confirmDesignAdaptivePlan,
  createDesignAdaptivePlan,
  fetchDesignArtifactBlob,
  generateDesignAdaptiveCampaign,
  generateDesignAdaptiveContent,
  listDesignContentVersions,
  prepareDesignExport,
  readDesignAdaptiveConfiguration,
  readDesignAdaptiveGenerationExecution,
  readDesignAdaptivePlan,
  readDesignProductIntelligence,
  refineDesignAdaptiveAsset,
  regenerateDesignAsset,
  retryDesignJob,
  reviewDesignAsset,
  saveDesignAdaptiveConfiguration,
  selectDesignAdaptiveAssetVersion,
  selectDesignContentVersion,
  updateDesignContent,
  type DesignAcceptedDto,
  type DesignAdaptiveAssetRefineInputDto,
  type DesignAdaptiveCampaignPlanDto,
  type DesignAdaptiveConfigurationDto,
  type DesignAdaptiveGenerationExecutionDto,
  type DesignContentHistoryDto,
  type DesignContentRewriteIntentDto,
  type DesignJobDto,
} from '@/api/design-generation';
import { PublicApiError } from '@/api/client';
import { verifyArtifact } from '../services/live/asset-access';
import { triggerBlobDownload } from '../services/export-service';
import type {
  CreativeThemeId,
  DesignProductProfile,
  HumanPresencePreference,
} from '../model/types';
import { StudioContext } from '../store/studio-context';
import { isDesignBackendMode, readPersistedLiveDesignIds, writePersistedLiveDesignIds,
  type PersistedLiveDesignIds } from '../services/live/mode-config';
import { designMessage } from '../services/live/commands';
import { mapLiveCampaignSnapshot, mapLiveDeliveryToAssets, mapLiveJobProgress } from '../services/live/response-mapper';
import { submitLiveGeneration, type RequestedWireRole } from '../services/live/workflow-actions';
import { useDesignArtifacts } from './use-design-artifacts';
import { useDesignGenerationJob, isRunning } from './use-design-generation-job';
import { useLiveCommand } from './use-live-command';
import { useDesignDraft } from './use-design-draft';
import { useDesignDelivery } from './use-design-delivery';

const ADAPTIVE_BRIEF_MAX_LEN = 500;

interface StudioInput {
  subject: string;
  projectId: string | null;
  generationId: string | null;
  step?: string;
  product: DesignProductProfile;
  selectedThemeId: CreativeThemeId;
  imageCount: number;
  aspectRatio: '1:1';
  humanPresence: HumanPresencePreference;
  creativeBrief: string;
  requestedRoles: RequestedWireRole[];
  includeContent: boolean;
  customTitle: string | null;
}

export function useDesignLiveController(input: StudioInput) {
  const enabled = isDesignBackendMode();
  const { subject, selectedThemeId, imageCount, aspectRatio, humanPresence, creativeBrief, requestedRoles, includeContent } = input;
  const client = useQueryClient();
  const store = useContext(StudioContext);
  const [ids, setIds] = useState<PersistedLiveDesignIds>(() => {
    const saved = readPersistedLiveDesignIds(subject);
    if (enabled && (!input.projectId || (input.projectId === saved.projectId
        && (!input.generationId || input.generationId === saved.activeGenerationId)))) return saved;
    return { projectId: input.projectId, campaignId: null, activeJobId: null, activeGenerationId: input.generationId };
  });
  const idsRef = useRef(ids);
  const update = useCallback((patch: Partial<PersistedLiveDesignIds>) => {
    const value = { ...idsRef.current, ...patch };
    idsRef.current = value;
    writePersistedLiveDesignIds(value, subject);
    setIds(value);
  }, [subject]);
  const observer = useDesignGenerationJob(enabled, subject, ids);
  const { campaign, campaignKey, job, primary, refresh, analysisJob } = observer;
  const campaignIdForQueries = campaign?.draft.id ?? null;
  const analysisIdForIntel = campaign?.analysis?.id ?? null;
  const intelligenceQuery = useQuery({
    queryKey: ['design-product-intelligence', subject, campaignIdForQueries, analysisIdForIntel],
    queryFn: ({ signal }) =>
      readDesignProductIntelligence(campaignIdForQueries!, analysisIdForIntel!, signal),
    enabled: Boolean(enabled && campaignIdForQueries && analysisIdForIntel),
    staleTime: 60_000,
    retry: false,
  });

  const adaptiveQueryKey = useMemo(
    () => ['design-adaptive-config', subject, campaignIdForQueries] as const,
    [subject, campaignIdForQueries],
  );
  const adaptiveConfigQuery = useQuery({
    queryKey: adaptiveQueryKey,
    queryFn: ({ signal }) => readDesignAdaptiveConfiguration(campaignIdForQueries!, signal),
    enabled: Boolean(enabled && campaignIdForQueries),
    staleTime: 30_000,
    retry: false,
  });

  const adaptivePlanQueryKey = useMemo(
    () => ['design-adaptive-plan', subject, campaignIdForQueries] as const,
    [subject, campaignIdForQueries],
  );
  const adaptivePlanQuery = useQuery({
    queryKey: adaptivePlanQueryKey,
    queryFn: ({ signal }) => readDesignAdaptivePlan(campaignIdForQueries!, signal),
    enabled: Boolean(
      enabled && campaignIdForQueries && (input.step === 'direction' || input.step === 'campaign'),
    ),
    staleTime: 15_000,
    retry: false,
  });

  const activeGenerationIdForExecution = ids.activeGenerationId ?? campaign?.generation?.id ?? null;
  const adaptiveExecutionQueryKey = useMemo(
    () => ['design-adaptive-execution', subject, campaignIdForQueries, activeGenerationIdForExecution] as const,
    [subject, campaignIdForQueries, activeGenerationIdForExecution],
  );
  const adaptiveExecutionQuery = useQuery({
    queryKey: adaptiveExecutionQueryKey,
    queryFn: async ({ signal }) => {
      try {
        const res = await readDesignAdaptiveGenerationExecution(
          campaignIdForQueries!,
          activeGenerationIdForExecution!,
          signal,
        );
        if (!res || typeof res !== 'object' || !res.progress || !Array.isArray(res.items)) {
          return null;
        }
        return res;
      } catch (err) {
        if (err instanceof PublicApiError && err.status === 404) {
          return null;
        }
        throw err;
      }
    },
    enabled: Boolean(
      enabled
      && campaignIdForQueries
      && activeGenerationIdForExecution
      && input.step === 'campaign',
    ),
    refetchInterval: (query) => {
      const data = query.state.data as DesignAdaptiveGenerationExecutionDto | null | undefined;
      if (!data || !Array.isArray(data.items)) return false;
      const inFlight =
        data.jobState === 'QUEUED'
        || data.jobState === 'RUNNING'
        || data.jobState === 'CANCEL_PENDING'
        || data.items.some((item) => item.jobState === 'QUEUED' || item.jobState === 'RUNNING' || item.jobState === 'VERIFYING');
      return inFlight ? 1200 : false;
    },
    retry: false,
  });

  const contentHistoryQueryKey = useMemo(
    () => ['design-content-history', subject, campaignIdForQueries, activeGenerationIdForExecution] as const,
    [subject, campaignIdForQueries, activeGenerationIdForExecution],
  );
  const contentHistoryQuery = useQuery({
    queryKey: contentHistoryQueryKey,
    queryFn: async ({ signal }) => {
      try {
        return await listDesignContentVersions(
          { campaignId: campaignIdForQueries!, generationId: activeGenerationIdForExecution! },
          signal,
        );
      } catch (err) {
        if (err instanceof PublicApiError && err.status === 404) {
          return null;
        }
        throw err;
      }
    },
    enabled: Boolean(
      enabled
      && campaignIdForQueries
      && activeGenerationIdForExecution
      && input.step === 'campaign',
    ),
    refetchInterval: (query) => {
      const data = query.state.data as DesignContentHistoryDto | null | undefined;
      if (!data) return false;
      const inFlight =
        data.contentStatus === 'QUEUED'
        || data.contentStatus === 'RUNNING'
        || Boolean(data.activeJobId);
      return inFlight ? 1200 : false;
    },
    retry: false,
  });

  const command = useLiveCommand(refresh, input.step);
  const { busy, error, run, replay, conflict } = command;
  const states = useDesignArtifacts(subject, campaign, adaptiveExecutionQuery.data ?? null);
  const watch = useCallback((receipt: DesignAcceptedDto) => {
    if (!receipt.jobId || receipt.campaignId !== campaign?.draft.id) throw new PublicApiError({ code: 'BAD_RESPONSE' });
    update({ activeJobId: receipt.jobId, campaignId: receipt.campaignId,
      ...(receipt.generationId ? { activeGenerationId: receipt.generationId } : {}) });
  }, [campaign?.draft.id, update]);
  const draft = useDesignDraft(enabled, subject, ids.projectId, input.step, observer, command, states,
    (projectId, campaignId) => update({ projectId, campaignId }), watch);
  const delivery = useDesignDelivery(campaign, command, refresh, watch);

  // Hydrate Adaptive Creative Studio fields once per campaign from persisted backend configuration.
  const hydratedAdaptiveId = useRef<string | null>(null);
  useEffect(() => {
    const cfg = adaptiveConfigQuery.data;
    if (!cfg || hydratedAdaptiveId.current === cfg.campaignId) return;
    hydratedAdaptiveId.current = cfg.campaignId;
    store.setState({ selectedThemeId: cfg.themeId });
    store.getState().setImageCount(cfg.imageCount);
    store.getState().setHumanPresence(cfg.humanPresence ?? 'AUTO');
    store.getState().setCreativeBrief(cfg.creativeBrief);
    store.getState().setIncludeMarketingContent(cfg.includeContent);
  }, [adaptiveConfigQuery.data, store]);

  const [adaptiveSaving, setAdaptiveSaving] = useState(false);
  const [adaptivePlanning, setAdaptivePlanning] = useState(false);
  const [adaptivePlanConfirming, setAdaptivePlanConfirming] = useState(false);
  const [adaptiveGenerating, setAdaptiveGenerating] = useState(false);
  const [contentSubmitting, setContentSubmitting] = useState(false);
  const [contentSaving, setContentSaving] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  const [approvingSlotId, setApprovingSlotId] = useState<string | null>(null);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [planSubmittedLocally, setPlanSubmittedLocally] = useState(false);

  const adaptiveConfig: DesignAdaptiveConfigurationDto | null = adaptiveConfigQuery.data ?? null;
  const adaptivePlan: DesignAdaptiveCampaignPlanDto | null = adaptivePlanQuery.data ?? null;
  const adaptiveExecution: DesignAdaptiveGenerationExecutionDto | null = adaptiveExecutionQuery.data ?? null;
  const contentHistory: DesignContentHistoryDto | null = contentHistoryQuery.data ?? null;

  // Keep adaptive execution & content history synchronized whenever job polling advances or settles.
  useEffect(() => {
    if (!enabled || input.step !== 'campaign' || !campaignIdForQueries || !activeGenerationIdForExecution) {
      return;
    }
    void client.invalidateQueries({ queryKey: adaptiveExecutionQueryKey });
    void client.invalidateQueries({ queryKey: contentHistoryQueryKey });
  }, [enabled, input.step, campaignIdForQueries, activeGenerationIdForExecution, job?.state, job?.updatedAt, campaign?.generation?.revision, client, adaptiveExecutionQueryKey, contentHistoryQueryKey]);

  // Surface failed CONTENT_REGEN job errors cleanly without erasing previous valid copy or images.
  useEffect(() => {
    if (job?.operation === 'CONTENT_REGEN' && (job.state === 'FAILED_FINAL' || job.state === 'FAILED_RETRYABLE')) {
      setContentError(
        job.error?.message
          ? `Không thể tạo nội dung bài đăng: ${job.error.message}`
          : 'Không thể tạo nội dung bài đăng lúc này. Nội dung và bộ ảnh trước đó vẫn được giữ nguyên.',
      );
    } else if (job?.operation === 'CONTENT_REGEN' && job.state === 'SUCCEEDED') {
      setContentError(null);
    }
  }, [job?.operation, job?.state, job?.error?.message]);

  // Refresh campaign snapshot whenever adaptive completed count increases so artifact blobs hydrate promptly.
  const lastCompletedRef = useRef<number>(0);
  useEffect(() => {
    const completed = adaptiveExecution?.progress?.completed ?? 0;
    if (completed > lastCompletedRef.current) {
      lastCompletedRef.current = completed;
      void client.invalidateQueries({ queryKey: campaignKey });
    } else if (completed === 0) {
      lastCompletedRef.current = 0;
    }
  }, [adaptiveExecution?.progress?.completed, client, campaignKey]);
  const active = observer.jobs.some(isRunning) || Boolean(campaign?.activeJobIds.some(id =>
    !observer.jobs.some(item => item.id === id)));
  const onHold = observer.jobs.some(item => item.error?.code === 'DESIGN_WORKER_OUTCOME_UNKNOWN');

  const trimmedBrief = creativeBrief.trim();
  const briefTooLong = trimmedBrief.length > ADAPTIVE_BRIEF_MAX_LEN;
  const currentApprovedProfileId = campaign?.draft.state === 'READY' ? (campaign.draft.profile?.id ?? null) : null;
  const hasApprovedProfile = Boolean(currentApprovedProfileId);
  const hasValidReference = Boolean(campaign && campaign.draft.referenceIds.length >= 1);

  const adaptiveDirty = Boolean(
    adaptiveConfig
    && (
      !adaptiveConfig.persisted
      || adaptiveConfig.themeId !== selectedThemeId
      || adaptiveConfig.imageCount !== imageCount
      || adaptiveConfig.aspectRatio !== aspectRatio
      || (adaptiveConfig.humanPresence ?? 'AUTO') !== humanPresence
      || adaptiveConfig.creativeBrief !== trimmedBrief
      || adaptiveConfig.includeContent !== includeContent
      || adaptiveConfig.profileBindingStatus === 'STALE'
    ),
  );

  const canSaveAdaptiveConfiguration = Boolean(
    campaign
    && draft.ready
    && draft.initialized
    && hasApprovedProfile
    && hasValidReference
    && !briefTooLong
    && imageCount >= 1
    && imageCount <= 5
    && aspectRatio === '1:1'
    && !busy
    && !active
    && !adaptiveSaving
    && !conflict
    && !onHold
    && !observer.campaignError,
  );

  const saveAdaptiveConfiguration = useCallback(async (markPlanRequested = false) => {
    if (!campaign || !ids.projectId || !canSaveAdaptiveConfiguration) return null;
    setAdaptiveSaving(true);
    try {
      const saved = await run(async (signal) => {
        const result = await saveDesignAdaptiveConfiguration(
          campaign.draft.id,
          {
            expectedRevision: campaign.draft.revision,
            configurationVersion: 'adaptive-studio.v1',
            themeId: selectedThemeId,
            imageCount,
            aspectRatio,
            humanPresence,
            creativeBrief: trimmedBrief,
            includeContent,
            approvedProductProfileId: currentApprovedProfileId,
          },
          signal,
        );
        signal.throwIfAborted();
        client.setQueryData(adaptiveQueryKey, result);
        client.setQueryData(campaignKey, {
          ...campaign,
          draft: {
            ...campaign.draft,
            revision: result.draftRevision,
            settings: {
              ...campaign.draft.settings,
              themeId: result.themeId,
              includeContent: result.includeContent,
            },
          },
        });
        draft.setSettingsBase({
          ...campaign.draft.settings,
          themeId: result.themeId,
          includeContent: result.includeContent,
        });
        return result;
      }, 'Không thể lưu cấu hình chiến dịch.');
      if (saved && markPlanRequested) {
        setPlanSubmittedLocally(true);
      }
      if (saved) {
        await client.invalidateQueries({ queryKey: adaptivePlanQueryKey });
      }
      return saved ?? null;
    } finally {
      setAdaptiveSaving(false);
    }
  }, [
    campaign, ids.projectId, canSaveAdaptiveConfiguration, run, selectedThemeId,
    imageCount, aspectRatio, humanPresence, trimmedBrief, includeContent, currentApprovedProfileId,
    client, adaptiveQueryKey, adaptivePlanQueryKey, campaignKey, draft,
  ]);

  const runAdaptivePlanning = useCallback(async () => {
    if (!campaign || !canSaveAdaptiveConfiguration || adaptivePlanning) return null;
    let currentRevision = campaign.draft.revision;
    if (adaptiveDirty) {
      const saved = await saveAdaptiveConfiguration(false);
      if (!saved) return null;
      currentRevision = saved.draftRevision;
    }
    setAdaptivePlanning(true);
    try {
      const planned = await run(async (signal) => {
        const result = await replay(
          ['adaptive-plan', campaign.draft.id, currentRevision],
          (key) => createDesignAdaptivePlan(campaign.draft.id, { expectedRevision: currentRevision }, key, signal),
        );
        signal.throwIfAborted();
        client.setQueryData(adaptivePlanQueryKey, result);
        await client.invalidateQueries({ queryKey: campaignKey });
        return result;
      }, 'Không thể tạo kế hoạch chiến dịch AI.');
      return planned ?? null;
    } finally {
      setAdaptivePlanning(false);
      await client.invalidateQueries({ queryKey: adaptivePlanQueryKey });
      await client.invalidateQueries({ queryKey: adaptiveQueryKey });
    }
  }, [
    campaign, canSaveAdaptiveConfiguration, adaptivePlanning, adaptiveDirty,
    saveAdaptiveConfiguration, run, replay, client, adaptivePlanQueryKey, adaptiveQueryKey, campaignKey,
  ]);

  const confirmAdaptivePlan = useCallback(async () => {
    if (
      !campaign
      || !adaptivePlan
      || !adaptivePlan.planId
      || !adaptivePlan.planDigest
      || adaptivePlanConfirming
    ) {
      return null;
    }
    setAdaptivePlanConfirming(true);
    try {
      const confirmed = await run(async (signal) => {
        const result = await replay(
          ['adaptive-plan-confirm', campaign.draft.id, adaptivePlan.planId, adaptivePlan.planDigest],
          (key) =>
            confirmDesignAdaptivePlan(
              campaign.draft.id,
              {
                expectedRevision: adaptivePlan.draftRevision,
                planId: adaptivePlan.planId!,
                expectedPlanDigest: adaptivePlan.planDigest!,
              },
              key,
              signal,
            ),
        );
        signal.throwIfAborted();
        client.setQueryData(adaptivePlanQueryKey, result);
        await client.invalidateQueries({ queryKey: campaignKey });
        return result;
      }, 'Không thể xác nhận kế hoạch chiến dịch.');
      return confirmed ?? null;
    } finally {
      setAdaptivePlanConfirming(false);
    }
  }, [campaign, adaptivePlan, adaptivePlanConfirming, run, replay, client, adaptivePlanQueryKey, campaignKey]);

  const startAdaptiveGeneration = useCallback(async () => {
    if (
      !campaign
      || !adaptivePlan
      || adaptivePlan.status !== 'PLAN_CONFIRMED'
      || adaptivePlan.compatibilityStatus !== 'CURRENT'
      || !adaptivePlan.planId
      || !adaptivePlan.planRevision
      || !adaptivePlan.planDigest
      || adaptiveGenerating
    ) {
      return null;
    }
    setAdaptiveGenerating(true);
    try {
      const accepted = await run(async (signal) => {
        const receipt = await replay(
          [
            'adaptive-generate',
            campaign.draft.id,
            campaign.draft.revision,
            adaptivePlan.planId,
            adaptivePlan.planRevision,
            adaptivePlan.planDigest,
          ],
          (key) =>
            generateDesignAdaptiveCampaign(
              campaign.draft.id,
              {
                expectedRevision: campaign.draft.revision,
                planId: adaptivePlan.planId!,
                expectedPlanRevision: adaptivePlan.planRevision!,
                expectedPlanDigest: adaptivePlan.planDigest!,
              },
              key,
              signal,
            ),
        );
        signal.throwIfAborted();
        watch(receipt);
        await client.invalidateQueries({ queryKey: campaignKey });
        await client.invalidateQueries({
          queryKey: ['design-adaptive-execution', subject, campaign.draft.id],
        });
        return receipt;
      }, 'Không thể bắt đầu tạo bộ ảnh quảng cáo.');
      return accepted ?? null;
    } finally {
      setAdaptiveGenerating(false);
    }
  }, [campaign, adaptivePlan, adaptiveGenerating, run, replay, watch, client, campaignKey, subject]);

  const retryAdaptiveImage = useCallback(async (slotId: string) => {
    if (!campaign || !adaptiveExecution) return null;
    const targetItem = adaptiveExecution.items.find((item) => item.slotId === slotId);
    if (!targetItem || !targetItem.canRetry) return null;
    const accepted = await run(async (signal) => {
      const receipt = await replay(
        ['adaptive-retry-slot', campaign.draft.id, adaptiveExecution.generationId, slotId, targetItem.slotRevision],
        (key) =>
          regenerateDesignAsset(
            {
              campaignId: campaign.draft.id,
              generationId: adaptiveExecution.generationId,
              slotId,
            },
            { expectedSlotRevision: targetItem.slotRevision },
            key,
            signal,
          ),
      );
      signal.throwIfAborted();
      watch(receipt);
      await client.invalidateQueries({ queryKey: adaptiveExecutionQueryKey });
      await client.invalidateQueries({ queryKey: campaignKey });
      return receipt;
    }, 'Không thể thử lại ảnh này.');
    return accepted ?? null;
  }, [campaign, adaptiveExecution, run, replay, watch, client, adaptiveExecutionQueryKey, campaignKey]);

  const refineAdaptiveImage = useCallback(async (
    slotId: string,
    payload: Omit<DesignAdaptiveAssetRefineInputDto, 'expectedSlotRevision'>,
  ) => {
    if (!campaign || !adaptiveExecution) return null;
    const targetItem = adaptiveExecution.items.find((item) => item.slotId === slotId);
    if (!targetItem || !targetItem.canRefine) return null;
    const accepted = await run(async (signal) => {
      const receipt = await replay(
        [
          'adaptive-refine-slot',
          campaign.draft.id,
          adaptiveExecution.generationId,
          slotId,
          targetItem.slotRevision,
          payload.refinementIntent,
          payload.sourceOutputAssetVersionId ?? targetItem.selectedVersionId ?? '',
        ],
        (key) =>
          refineDesignAdaptiveAsset(
            {
              campaignId: campaign.draft.id,
              generationId: adaptiveExecution.generationId,
              slotId,
            },
            {
              expectedSlotRevision: targetItem.slotRevision,
              refinementIntent: payload.refinementIntent,
              sourceOutputAssetVersionId: payload.sourceOutputAssetVersionId ?? targetItem.selectedVersionId ?? null,
              userReportedIssue: payload.userReportedIssue ?? null,
            },
            key,
            signal,
          ),
      );
      signal.throwIfAborted();
      watch(receipt);
      await client.invalidateQueries({ queryKey: adaptiveExecutionQueryKey });
      await client.invalidateQueries({ queryKey: campaignKey });
      return receipt;
    }, 'Không thể tạo phiên bản mới cho ảnh này.');
    return accepted ?? null;
  }, [campaign, adaptiveExecution, run, replay, watch, client, adaptiveExecutionQueryKey, campaignKey]);

  const selectAdaptiveImageVersion = useCallback(async (
    slotId: string,
    assetVersionId: string,
    decision: 'KEEP_CURRENT' | 'USE_VERSION',
  ) => {
    if (!campaign || !adaptiveExecution) return null;
    const targetItem = adaptiveExecution.items.find((item) => item.slotId === slotId);
    if (!targetItem) return null;
    const updated = await run(async (signal) => {
      const nextExec = await replay(
        [
          'adaptive-select-version',
          campaign.draft.id,
          adaptiveExecution.generationId,
          slotId,
          targetItem.slotRevision,
          assetVersionId,
          decision,
        ],
        (key) =>
          selectDesignAdaptiveAssetVersion(
            {
              campaignId: campaign.draft.id,
              generationId: adaptiveExecution.generationId,
              slotId,
            },
            {
              expectedSlotRevision: targetItem.slotRevision,
              assetVersionId,
              decision,
            },
            key,
            signal,
          ),
      );
      signal.throwIfAborted();
      client.setQueryData(adaptiveExecutionQueryKey, nextExec);
      await client.invalidateQueries({ queryKey: campaignKey });
      return nextExec;
    }, 'Không thể cập nhật phiên bản ảnh đã chọn.');
    return updated ?? null;
  }, [campaign, adaptiveExecution, run, replay, client, adaptiveExecutionQueryKey, campaignKey]);

  const generateAdaptiveContent = useCallback(async (
    rewriteIntent: DesignContentRewriteIntentDto = 'REGENERATE',
    instruction?: string | null,
  ): Promise<boolean> => {
    if (!campaign || !adaptiveExecution) return false;
    setContentSubmitting(true);
    setContentError(null);
    try {
      const expectedVersion = contentHistory?.latestVersion ?? 0;
      const accepted = await run(async (signal) => {
        const receipt = await replay(
          [
            'adaptive-content-generate',
            campaign.draft.id,
            adaptiveExecution.generationId,
            expectedVersion,
            rewriteIntent,
            instruction ?? '',
          ],
          (key) =>
            generateDesignAdaptiveContent(
              { campaignId: campaign.draft.id, generationId: adaptiveExecution.generationId },
              {
                expectedContentVersion: expectedVersion,
                rewriteIntent,
                instruction: instruction ?? null,
              },
              key,
              signal,
            ),
        );
        signal.throwIfAborted();
        watch(receipt);
        await client.invalidateQueries({ queryKey: contentHistoryQueryKey });
        await client.invalidateQueries({ queryKey: campaignKey });
        return receipt;
      }, 'Không thể gửi yêu cầu tạo nội dung bài đăng.');
      if (!accepted) {
        setContentError('Không thể gửi yêu cầu tạo nội dung bài đăng. Vui lòng thử lại.');
      }
      return Boolean(accepted);
    } finally {
      setContentSubmitting(false);
    }
  }, [campaign, adaptiveExecution, contentHistory?.latestVersion, run, replay, watch, client, contentHistoryQueryKey, campaignKey]);

  const saveAdaptiveContent = useCallback(async (fields: {
    readonly headline: string;
    readonly caption: string;
    readonly cta: string;
    readonly hashtags: string[];
  }): Promise<boolean> => {
    if (!campaign || !adaptiveExecution) return false;
    setContentSaving(true);
    setContentError(null);
    try {
      const expectedVersion = contentHistory?.latestVersion ?? 0;
      const saved = await run(async (signal) => {
        const result = await replay(
          [
            'adaptive-content-save',
            campaign.draft.id,
            adaptiveExecution.generationId,
            expectedVersion,
            fields,
          ],
          (key) =>
            updateDesignContent(
              { campaignId: campaign.draft.id, generationId: adaptiveExecution.generationId },
              { expectedContentVersion: expectedVersion, fields },
              key,
              signal,
            ),
        );
        signal.throwIfAborted();
        await client.invalidateQueries({ queryKey: contentHistoryQueryKey });
        await client.invalidateQueries({ queryKey: campaignKey });
        return result;
      }, 'Nội dung chứa thông tin chưa được duyệt hoặc chưa hợp lệ.');
      if (!saved) {
        setContentError('Nội dung chứa tuyên bố chưa được xác nhận, liên kết/giá tiền không hợp lệ hoặc hashtag trùng lặp.');
      }
      return Boolean(saved);
    } finally {
      setContentSaving(false);
    }
  }, [campaign, adaptiveExecution, contentHistory?.latestVersion, run, replay, client, contentHistoryQueryKey, campaignKey]);

  const selectAdaptiveContentVersion = useCallback(async (contentVersionId: string): Promise<boolean> => {
    if (!campaign || !adaptiveExecution) return false;
    setContentSaving(true);
    setContentError(null);
    try {
      const expectedVersion = contentHistory?.latestVersion ?? 0;
      const updated = await run(async (signal) => {
        const nextHistory = await replay(
          [
            'adaptive-content-select',
            campaign.draft.id,
            adaptiveExecution.generationId,
            expectedVersion,
            contentVersionId,
          ],
          (key) =>
            selectDesignContentVersion(
              { campaignId: campaign.draft.id, generationId: adaptiveExecution.generationId },
              { expectedContentVersion: expectedVersion, contentVersionId },
              key,
              signal,
            ),
        );
        signal.throwIfAborted();
        client.setQueryData(contentHistoryQueryKey, nextHistory);
        await client.invalidateQueries({ queryKey: campaignKey });
        return nextHistory;
      }, 'Không thể khôi phục phiên bản nội dung này.');
      return Boolean(updated);
    } finally {
      setContentSaving(false);
    }
  }, [campaign, adaptiveExecution, contentHistory?.latestVersion, run, replay, client, contentHistoryQueryKey, campaignKey]);

  const approveAdaptiveAssetVersion = useCallback(async (
    slotId: string,
    assetVersionId: string,
  ): Promise<boolean> => {
    if (!campaign || !adaptiveExecution) return false;
    const targetItem = adaptiveExecution.items.find((item) => item.slotId === slotId);
    if (!targetItem) return false;
    setApprovingSlotId(slotId);
    try {
      const reviewed = await run(async (signal) => {
        const body = {
          expectedSlotRevision: targetItem.slotRevision,
          assetVersionId,
          decision: 'APPROVE' as const,
        };
        const result = await replay(
          ['adaptive-approve-asset', campaign.draft.id, adaptiveExecution.generationId, slotId, body],
          (key) =>
            reviewDesignAsset(
              { campaignId: campaign.draft.id, generationId: adaptiveExecution.generationId, slotId },
              body,
              key,
              signal,
            ),
        );
        signal.throwIfAborted();
        await client.invalidateQueries({ queryKey: adaptiveExecutionQueryKey });
        await client.invalidateQueries({ queryKey: campaignKey });
        return result;
      }, 'Không thể duyệt ảnh cho bước xuất.');
      return Boolean(reviewed);
    } finally {
      setApprovingSlotId(null);
    }
  }, [campaign, adaptiveExecution, run, replay, client, adaptiveExecutionQueryKey, campaignKey]);

  const exportAdaptiveImage = useCallback(async (
    assetVersionId: string,
    artifact: {
      readonly id: string;
      readonly mime: 'image/png' | 'image/webp';
      readonly sizeBytes: number;
      readonly sha256: string;
      readonly width: number;
      readonly height: number;
    },
  ): Promise<boolean> => {
    if (!campaign || !adaptiveExecution) return false;
    setExportingKey(`image:${assetVersionId}`);
    try {
      const ok = await run(async (signal) => {
        const manifest = await prepareDesignExport(
          { campaignId: campaign.draft.id, generationId: adaptiveExecution.generationId },
          { assetVersionIds: [assetVersionId], contentVersionId: null },
          signal,
        );
        const file = manifest.assets[0];
        if (!file || file.sha256 !== artifact.sha256) {
          throw new PublicApiError({ code: 'DESIGN_INTEGRITY_FAILED', message: 'Mã kiểm tra tệp ảnh không khớp.' });
        }
        const blob = await fetchDesignArtifactBlob(file.artifactId, signal);
        await verifyArtifact(blob, {
          id: artifact.id,
          kind: 'IMAGE',
          sizeBytes: artifact.sizeBytes,
          sha256: artifact.sha256,
          mime: artifact.mime,
          width: artifact.width,
          height: artifact.height,
        });
        signal.throwIfAborted();
        triggerBlobDownload(blob, file.filename.replace(/[\\/]/g, '_'));
        return true;
      }, 'Không thể tải xuống ảnh đã duyệt.');
      return Boolean(ok);
    } finally {
      setExportingKey(null);
    }
  }, [campaign, adaptiveExecution, run]);

  const exportAllApprovedAdaptiveImages = useCallback(async (
    entries: readonly {
      readonly assetVersionId: string;
      readonly artifact: {
        readonly id: string;
        readonly mime: 'image/png' | 'image/webp';
        readonly sizeBytes: number;
        readonly sha256: string;
        readonly width: number;
        readonly height: number;
      };
    }[],
  ): Promise<boolean> => {
    if (!campaign || !adaptiveExecution || entries.length === 0) return false;
    setExportingKey('all-images');
    try {
      const ok = await run(async (signal) => {
        const manifest = await prepareDesignExport(
          { campaignId: campaign.draft.id, generationId: adaptiveExecution.generationId },
          { assetVersionIds: entries.map((e) => e.assetVersionId), contentVersionId: null },
          signal,
        );
        const byVersionId = new Map(entries.map((e) => [e.assetVersionId, e.artifact]));
        for (const file of manifest.assets) {
          const expected = byVersionId.get(file.assetVersionId);
          if (!expected || file.sha256 !== expected.sha256) {
            throw new PublicApiError({ code: 'DESIGN_INTEGRITY_FAILED', message: 'Mã kiểm tra tệp ảnh không khớp.' });
          }
          const blob = await fetchDesignArtifactBlob(file.artifactId, signal);
          await verifyArtifact(blob, {
            id: expected.id,
            kind: 'IMAGE',
            sizeBytes: expected.sizeBytes,
            sha256: expected.sha256,
            mime: expected.mime,
            width: expected.width,
            height: expected.height,
          });
          signal.throwIfAborted();
          triggerBlobDownload(blob, file.filename.replace(/[\\/]/g, '_'));
        }
        return true;
      }, 'Không thể tải tất cả ảnh đã duyệt.');
      return Boolean(ok);
    } finally {
      setExportingKey(null);
    }
  }, [campaign, adaptiveExecution, run]);

  const exportAdaptiveContentTxt = useCallback(async (contentVersionId: string): Promise<boolean> => {
    if (!campaign || !adaptiveExecution) return false;
    setExportingKey(`copy:${contentVersionId}`);
    try {
      const ok = await run(async (signal) => {
        const manifest = await prepareDesignExport(
          { campaignId: campaign.draft.id, generationId: adaptiveExecution.generationId },
          { assetVersionIds: [], contentVersionId },
          signal,
        );
        if (!manifest.copy) {
          throw new PublicApiError({ code: 'DESIGN_INTEGRITY_FAILED', message: 'Không tìm thấy nội dung để xuất.' });
        }
        signal.throwIfAborted();
        triggerBlobDownload(
          new Blob([manifest.copy.text], { type: 'text/plain;charset=utf-8' }),
          manifest.copy.filename.replace(/[\\/]/g, '_'),
        );
        return true;
      }, 'Không thể xuất tệp nội dung (.txt).');
      return Boolean(ok);
    } finally {
      setExportingKey(null);
    }
  }, [campaign, adaptiveExecution, run]);

  const contentGenerating = Boolean(
    contentSubmitting
    || contentHistory?.contentStatus === 'QUEUED'
    || contentHistory?.contentStatus === 'RUNNING'
    || Boolean(contentHistory?.activeJobId),
  );

  // Legacy generateCampaign retained strictly for backward-compatible programmatic callers (never invoked by adaptive Step 2 CTA).
  const digest = campaign?.eligibility.digest;
  const needsFallback = campaign?.eligibility.assignments.some(a => a.status === 'FALLBACK');
  const generateCampaign = () => run(async signal => {
    if (!ids.projectId || !campaign) return;
    const { accepted } = await replay(['generate', campaign.draft.id, campaign.draft.revision, digest],
      key => submitLiveGeneration({
        projectId: campaign.draft.projectId, campaign, themeId: selectedThemeId, requestedRoles, includeContent,
        acceptedFallbackRoles: needsFallback ? ['packaging'] : [], idempotencyKey: key, signal,
      }));
    signal.throwIfAborted();
    watch(accepted);
    return accepted;
  });

  const changeJob = (target: DesignJobDto, retry: boolean) => run(async signal => {
    if (retry && (target.state !== 'FAILED_RETRYABLE' || target.error?.code === 'DESIGN_WORKER_OUTCOME_UNKNOWN')) return;
    const receipt = await replay([retry ? 'retry' : 'cancel', target.id, target.revision],
      key => (retry ? retryDesignJob : cancelDesignJob)(target.id, key, signal));
    signal.throwIfAborted();
    if (receipt.jobId !== target.id) throw new PublicApiError({ code: 'BAD_RESPONSE' });
    watch(receipt);
    await observer.reload();
  });

  const liveAssets = useMemo(() => mapLiveDeliveryToAssets({
    campaign, job: primary ?? null, artifactStates: states, isSimulated: primary?.simulated ?? job?.simulated ?? false,
  }), [campaign, primary, states, job]);
  const liveProgress = mapLiveJobProgress(primary ?? job, liveAssets);
  const liveSnapshot = mapLiveCampaignSnapshot(campaign, input.product, liveAssets);
  const liveError = error ?? (observer.campaignError ? `Không thể tải chiến dịch. ${designMessage(observer.campaignError)}` : null);
  const link = (step: string, generation?: string | null) => {
    const current = idsRef.current;
    const query = new URLSearchParams();
    if (enabled && current.projectId) {
      query.set('projectId', current.projectId);
      const id = generation ?? current.activeGenerationId ?? campaign?.generation?.id;
      if (id) query.set('generationId', id);
    }
    return '/app/design-generation/' + step + (query.size ? '?' + query.toString() : '');
  };

  return {
    ...draft,
    isBackendMode: enabled,
    ids,
    campaign,
    productIntelligence: intelligenceQuery.data ?? null,
    adaptiveConfig,
    adaptiveLoading: adaptiveConfigQuery.isLoading,
    adaptiveSaving,
    adaptiveDirty,
    adaptivePlan,
    adaptivePlanning,
    adaptivePlanConfirming,
    adaptiveExecution,
    adaptiveGenerating,
    contentHistory,
    contentGenerating,
    contentSaving,
    contentError,
    approvingSlotId,
    exportingKey,
    runAdaptivePlanning,
    confirmAdaptivePlan,
    startAdaptiveGeneration,
    retryAdaptiveImage,
    refineAdaptiveImage,
    selectAdaptiveImageVersion,
    generateAdaptiveContent,
    saveAdaptiveContent,
    selectAdaptiveContentVersion,
    approveAdaptiveAssetVersion,
    exportAdaptiveImage,
    exportAllApprovedAdaptiveImages,
    exportAdaptiveContentTxt,
    planSubmittedLocally,
    canSaveAdaptiveConfiguration,
    saveAdaptiveConfiguration,
    job,
    analysisJob,
    delivery,
    states,
    liveAssets,
    liveProgress,
    liveSnapshot,
    liveError,
    active,
    onHold,
    changeJob,
    generateCampaign,
    canGenerate: canSaveAdaptiveConfiguration,
    isHydrating: observer.isHydrating,
    isAnalysisJobLoading: observer.isAnalysisJobLoading,
    isPollingError: observer.isPollingError,
    busy,
    syncing: adaptiveSaving,
    link,
    reload: async () => {
      await observer.reload();
      if (campaignIdForQueries) {
        await client.invalidateQueries({ queryKey: adaptiveQueryKey });
      }
    },
    conflict,
    dismiss: () => {
      command.clearConflict();
      command.setError(null);
    },
    cancelActiveJob: () => job && changeJob(job, false),
  };
}
