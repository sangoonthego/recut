import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelDesignJob,
  confirmDesignAdaptivePlan,
  createDesignAdaptivePlan,
  readDesignAdaptiveConfiguration,
  readDesignAdaptivePlan,
  readDesignProductIntelligence,
  retryDesignJob,
  saveDesignAdaptiveConfiguration,
  type DesignAcceptedDto,
  type DesignAdaptiveCampaignPlanDto,
  type DesignAdaptiveConfigurationDto,
  type DesignJobDto,
} from '@/api/design-generation';
import { PublicApiError } from '@/api/client';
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
    enabled: Boolean(enabled && campaignIdForQueries && input.step === 'direction'),
    staleTime: 15_000,
    retry: false,
  });

  const command = useLiveCommand(refresh, input.step);
  const { busy, error, run, replay, conflict } = command;
  const states = useDesignArtifacts(subject, campaign);
  const watch = (receipt: DesignAcceptedDto) => {
    if (!receipt.jobId || receipt.campaignId !== campaign?.draft.id) throw new PublicApiError({ code: 'BAD_RESPONSE' });
    update({ activeJobId: receipt.jobId, campaignId: receipt.campaignId,
      ...(receipt.generationId ? { activeGenerationId: receipt.generationId } : {}) });
  };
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
  const [planSubmittedLocally, setPlanSubmittedLocally] = useState(false);

  const adaptiveConfig: DesignAdaptiveConfigurationDto | null = adaptiveConfigQuery.data ?? null;
  const adaptivePlan: DesignAdaptiveCampaignPlanDto | null = adaptivePlanQuery.data ?? null;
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
    runAdaptivePlanning,
    confirmAdaptivePlan,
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
