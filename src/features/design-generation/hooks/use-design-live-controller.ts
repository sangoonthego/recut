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
  previewDesignAdaptiveAssetRefinement,
  readDesignAdaptiveConfiguration,
  readDesignAdaptiveGenerationExecution,
  readDesignAdaptivePlan,
  readDesignConfirmedProductIntelligence,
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
  type DesignAdaptiveAssetRefinePreviewDto,
  type DesignAdaptiveAssetRefinePreviewInputDto,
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

function formatContentFailureMessage(code?: string | null): string {
  switch (code) {
    case 'DESIGN_FACT_NOT_PERMITTED':
      return 'Nội dung AI tạo ra chứa thông tin chưa được xác nhận nên đã bị chặn để bảo vệ độ chính xác. Bộ ảnh và nội dung trước đó vẫn được giữ nguyên — bạn có thể bấm Thử lại.';
    case 'DESIGN_CAPABILITY_INVALID_OUTPUT':
      return 'Phản hồi từ AI viết nội dung chưa đúng định dạng để hiển thị. Bộ ảnh và nội dung trước đó vẫn được giữ nguyên — vui lòng bấm Thử lại.';
    case 'RATE_LIMITED':
    case 'AI_QUOTA_LIMITED':
    case 'DESIGN_BUDGET_EXHAUSTED':
      return 'Dịch vụ AI viết nội dung đang tạm giới hạn lượt gọi (HTTP 429). Bộ ảnh và nội dung trước đó vẫn được giữ nguyên — vui lòng thử lại sau ít phút.';
    case 'TIMEOUT':
    case 'AI_TIMEOUT':
      return 'AI viết nội dung phản hồi chậm hơn dự kiến. Bộ ảnh và nội dung trước đó vẫn được giữ nguyên — vui lòng bấm Thử lại.';
    case 'SERVICE_UNAVAILABLE':
    case 'SERVER_UNAVAILABLE':
    case 'AI_PROVIDER_UNAVAILABLE':
    case 'AI_UPSTREAM_UNAVAILABLE':
    case 'DESIGN_WORKER_UNAVAILABLE':
    case 'NETWORK_ERROR':
      return 'Dịch vụ AI viết nội dung hiện tạm gián đoạn. Bộ ảnh và nội dung trước đó vẫn được giữ nguyên — vui lòng bấm Thử lại sau giây lát.';
    case 'DESIGN_JOB_ACTIVE':
      return 'Yêu cầu tạo nội dung trước đó vẫn đang được xử lý. Vui lòng chờ hoàn tất trong giây lát.';
    case 'DESIGN_REVISION_CONFLICT':
      return 'Phiên bản nội dung đã được cập nhật mới hơn. Hãy thử lại để đồng bộ phiên bản mới nhất.';
    default:
      return 'Không thể tạo nội dung bài đăng lúc này. Bộ ảnh và nội dung trước đó vẫn được giữ nguyên — vui lòng bấm Thử lại.';
  }
}

export type AdaptiveOneClickStage =
  | 'IDLE'
  | 'SAVING_CONFIG'
  | 'PLANNING'
  | 'CONFIRMING_PLAN'
  | 'SUBMITTING_GENERATION'
  | 'FAILED';

export interface AdaptiveOneClickStatus {
  readonly stage: AdaptiveOneClickStage;
  readonly failedStage: Exclude<AdaptiveOneClickStage, 'IDLE' | 'FAILED'> | null;
  readonly message: string | null;
}

const IDLE_ONE_CLICK_STATUS: AdaptiveOneClickStatus = {
  stage: 'IDLE',
  failedStage: null,
  message: null,
};

export interface PreparedPlanLiveInputs {
  readonly themeId: CreativeThemeId;
  readonly imageCount: number;
  readonly aspectRatio: '1:1';
  readonly humanPresence: HumanPresencePreference;
  readonly creativeBrief: string;
  readonly includeContent: boolean;
  readonly approvedProductProfileId: string | null;
  readonly referenceIds: readonly string[];
}

export interface PreparedPlanReadiness {
  readonly hasActivePlan: boolean;
  readonly allPromptsCompiled: boolean;
  readonly isStale: boolean;
  readonly staleReasons: readonly string[];
  readonly readyForApproval: boolean;
}

export function buildPreparedPlanConfigFingerprint(inputs: PreparedPlanLiveInputs): string {
  return JSON.stringify({
    themeId: inputs.themeId,
    imageCount: inputs.imageCount,
    aspectRatio: inputs.aspectRatio,
    humanPresence: inputs.humanPresence,
    creativeBrief: inputs.creativeBrief.trim(),
    includeContent: inputs.includeContent,
    approvedProductProfileId: inputs.approvedProductProfileId,
    referenceIds: [...inputs.referenceIds],
  });
}

export function evaluatePreparedPlanState(
  plan: DesignAdaptiveCampaignPlanDto | null,
  inputs: PreparedPlanLiveInputs,
  adaptiveDirty: boolean,
): PreparedPlanReadiness {
  const hasActivePlan = Boolean(
    plan
    && plan.status !== 'NOT_PLANNED'
    && plan.status !== 'PLAN_FAILED'
    && Array.isArray(plan.imagePlans)
    && plan.imagePlans.length > 0,
  );
  if (!hasActivePlan || !plan) {
    return {
      hasActivePlan: false,
      allPromptsCompiled: false,
      isStale: false,
      staleReasons: [],
      readyForApproval: false,
    };
  }

  const compiledById = new Map(
    (plan.compiledPrompts ?? []).map((item) => [item.imageId, item]),
  );
  const allPromptsCompiled = plan.imagePlans.every((img) => {
    const compiled = compiledById.get(img.id);
    return Boolean(compiled && typeof compiled.prompt === 'string' && compiled.prompt.trim().length > 0);
  });

  const reasons = new Set<string>(plan.staleReasons ?? []);
  const snap = plan.configurationSnapshot as
    | {
        themeId?: string;
        imageCount?: number;
        aspectRatio?: string;
        humanPresence?: string;
        creativeBrief?: string;
        includeContent?: boolean;
        approvedProductProfileId?: string | null;
        referenceMediaDigests?: readonly { mediaId?: string }[];
      }
    | null
    | undefined;

  if (snap && typeof snap === 'object') {
    if (snap.themeId && snap.themeId !== inputs.themeId) reasons.add('THEME_CHANGED');
    if (typeof snap.imageCount === 'number' && snap.imageCount !== inputs.imageCount) {
      reasons.add('IMAGE_COUNT_CHANGED');
    }
    if (snap.aspectRatio && snap.aspectRatio !== inputs.aspectRatio) {
      reasons.add('ASPECT_RATIO_CHANGED');
    }
    if (snap.humanPresence && snap.humanPresence !== inputs.humanPresence) {
      reasons.add('HUMAN_PRESENCE_CHANGED');
    }
    if (typeof snap.creativeBrief === 'string' && snap.creativeBrief.trim() !== inputs.creativeBrief.trim()) {
      reasons.add('CREATIVE_BRIEF_CHANGED');
    }
    if (typeof snap.includeContent === 'boolean' && snap.includeContent !== inputs.includeContent) {
      reasons.add('INCLUDE_CONTENT_CHANGED');
    }
    if (
      snap.approvedProductProfileId
      && inputs.approvedProductProfileId
      && snap.approvedProductProfileId !== inputs.approvedProductProfileId
    ) {
      reasons.add('PROFILE_CHANGED');
    }
    if (Array.isArray(snap.referenceMediaDigests) && snap.referenceMediaDigests.length > 0) {
      const snapIds = snap.referenceMediaDigests
        .map((item) => item.mediaId)
        .filter((id): id is string => typeof id === 'string')
        .sort();
      const liveIds = [...inputs.referenceIds].sort();
      if (snapIds.length !== liveIds.length || snapIds.some((id, idx) => id !== liveIds[idx])) {
        reasons.add('REFERENCES_CHANGED');
      }
    }
  } else if (plan.imagePlans.length !== inputs.imageCount) {
    reasons.add('IMAGE_COUNT_CHANGED');
  }

  const isStale =
    plan.compatibilityStatus === 'STALE'
    || adaptiveDirty
    || reasons.size > 0;
  const readyForApproval =
    allPromptsCompiled
    && !isStale
    && Boolean(plan.planId && plan.planDigest)
    && (plan.status === 'PLAN_REVIEW' || plan.status === 'PLAN_CONFIRMED');

  return {
    hasActivePlan: true,
    allPromptsCompiled,
    isStale,
    staleReasons: [...reasons],
    readyForApproval,
  };
}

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

export function buildAdaptiveRefineReplayKey(input: {
  readonly campaignId: string;
  readonly generationId: string;
  readonly slotId: string;
  readonly slotRevision: number;
  readonly refinementIntent: DesignAdaptiveAssetRefineInputDto['refinementIntent'];
  readonly sourceOutputAssetVersionId: string;
  readonly userReportedIssue?: string | null;
}): readonly unknown[] {
  const normalizedIssue = (input.userReportedIssue ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  return [
    'adaptive-refine-slot',
    input.campaignId,
    input.generationId,
    input.slotId,
    input.slotRevision,
    input.refinementIntent,
    input.sourceOutputAssetVersionId,
    normalizedIssue,
  ];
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
  const pinnedVisualProfileId = campaign?.draft.profile?.visualProfileId ?? null;

  const intelligenceQuery = useQuery({
    queryKey: ['design-product-intelligence', subject, campaignIdForQueries, analysisIdForIntel],
    queryFn: ({ signal }) =>
      readDesignProductIntelligence(campaignIdForQueries!, analysisIdForIntel!, signal),
    enabled: Boolean(enabled && campaignIdForQueries && analysisIdForIntel),
    staleTime: 60_000,
    retry: false,
  });

  const confirmedIntelligenceQuery = useQuery({
    queryKey: [
      'design-confirmed-product-intelligence',
      subject,
      campaignIdForQueries,
      pinnedVisualProfileId,
    ],
    queryFn: ({ signal }) =>
      readDesignConfirmedProductIntelligence(campaignIdForQueries!, pinnedVisualProfileId!, signal),
    enabled: Boolean(enabled && campaignIdForQueries && pinnedVisualProfileId),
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
  const [oneClickStatus, setOneClickStatus] = useState<AdaptiveOneClickStatus>(IDLE_ONE_CLICK_STATUS);
  const planningInFlightRef = useRef(false);
  const generatingInFlightRef = useRef(false);
  const oneClickInFlightRef = useRef(false);
  const planPrepSeqRef = useRef(0);
  const configFingerprintRef = useRef<string>('');
  const [step2Error, setStep2Error] = useState<string | null>(null);
  const [contentSubmitting, setContentSubmitting] = useState(false);
  const [contentSaving, setContentSaving] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  const contentInFlightRef = useRef(false);
  const contentAbortRef = useRef<AbortController | null>(null);
  const lastContentJobStatusRef = useRef<string | null>(null);
  useEffect(() => () => contentAbortRef.current?.abort(), []);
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
    const statusKey = job?.operation === 'CONTENT_REGEN'
      ? `${job.id}:${job.state}:${job.revision}:${job.error?.code ?? ''}`
      : null;
    if (!statusKey || lastContentJobStatusRef.current === statusKey) return;
    lastContentJobStatusRef.current = statusKey;
    if (job?.operation === 'CONTENT_REGEN' && (job.state === 'FAILED_FINAL' || job.state === 'FAILED_RETRYABLE')) {
      setContentError(formatContentFailureMessage(job.error?.code));
    } else if (job?.operation === 'CONTENT_REGEN' && (job.state === 'SUCCEEDED' || job.state === 'QUEUED' || job.state === 'RUNNING')) {
      setContentError(null);
    }
  }, [job?.id, job?.operation, job?.state, job?.revision, job?.error?.code]);

  // Surface isolated content history fetch errors without clearing already-loaded versions or the campaign workspace.
  useEffect(() => {
    if (contentHistoryQuery.isError && !contentSubmitting && !contentSaving) {
      const err = contentHistoryQuery.error;
      const code = err instanceof PublicApiError ? err.code : null;
      setContentError(formatContentFailureMessage(code));
    }
  }, [contentHistoryQuery.isError, contentHistoryQuery.error, contentSubmitting, contentSaving]);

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

  const livePlanInputs = useMemo<PreparedPlanLiveInputs>(
    () => ({
      themeId: selectedThemeId,
      imageCount,
      aspectRatio,
      humanPresence,
      creativeBrief: trimmedBrief,
      includeContent,
      approvedProductProfileId: currentApprovedProfileId,
      referenceIds: campaign?.draft.referenceIds ?? [],
    }),
    [
      selectedThemeId,
      imageCount,
      aspectRatio,
      humanPresence,
      trimmedBrief,
      includeContent,
      currentApprovedProfileId,
      campaign?.draft.referenceIds,
    ],
  );
  const currentConfigFingerprint = useMemo(
    () => buildPreparedPlanConfigFingerprint(livePlanInputs),
    [livePlanInputs],
  );
  // Keep synchronous ref updated on every render so in-flight preparation responses detect newer edits immediately
  configFingerprintRef.current = currentConfigFingerprint;

  const preparedPlanReadiness = useMemo(
    () => evaluatePreparedPlanState(adaptivePlan, livePlanInputs, adaptiveDirty),
    [adaptivePlan, livePlanInputs, adaptiveDirty],
  );

  useEffect(() => {
    setStep2Error(null);
  }, [currentConfigFingerprint]);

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

  const prepareAdaptivePlan = useCallback(async (): Promise<DesignAdaptiveCampaignPlanDto | null> => {
    if (
      !campaign
      || !ids.projectId
      || !canSaveAdaptiveConfiguration
      || adaptivePlanning
      || planningInFlightRef.current
      || generatingInFlightRef.current
    ) {
      return null;
    }

    const mySeq = ++planPrepSeqRef.current;
    const capturedFingerprint = configFingerprintRef.current;
    const needsConfigSave = !adaptiveConfig || adaptiveDirty;
    const initialStage: Exclude<AdaptiveOneClickStage, 'IDLE' | 'FAILED'> =
      needsConfigSave ? 'SAVING_CONFIG' : 'PLANNING';

    planningInFlightRef.current = true;
    setStep2Error(null);
    setOneClickStatus({ stage: initialStage, failedStage: null, message: null });

    let activeStage: Exclude<AdaptiveOneClickStage, 'IDLE' | 'FAILED'> = initialStage;

    try {
      const prepared = await run(async (signal) => {
        let currentRevision = campaign.draft.revision;
        let currentCampaign = campaign;

        try {
          if (needsConfigSave) {
            activeStage = 'SAVING_CONFIG';
            setOneClickStatus({ stage: 'SAVING_CONFIG', failedStage: null, message: null });
            setAdaptiveSaving(true);
            try {
              const savedConfig = await saveDesignAdaptiveConfiguration(
                currentCampaign.draft.id,
                {
                  expectedRevision: currentRevision,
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
              if (
                planPrepSeqRef.current !== mySeq
                || configFingerprintRef.current !== capturedFingerprint
              ) {
                return null;
              }
              currentRevision = savedConfig.draftRevision;
              currentCampaign = {
                ...currentCampaign,
                draft: {
                  ...currentCampaign.draft,
                  revision: savedConfig.draftRevision,
                  settings: {
                    ...currentCampaign.draft.settings,
                    themeId: savedConfig.themeId,
                    includeContent: savedConfig.includeContent,
                  },
                },
              };
              client.setQueryData(adaptiveQueryKey, savedConfig);
              client.setQueryData(campaignKey, currentCampaign);
              draft.setSettingsBase({
                ...currentCampaign.draft.settings,
                themeId: savedConfig.themeId,
                includeContent: savedConfig.includeContent,
              });
            } finally {
              setAdaptiveSaving(false);
            }
          }

          activeStage = 'PLANNING';
          setOneClickStatus({ stage: 'PLANNING', failedStage: null, message: null });
          setAdaptivePlanning(true);
          try {
            const planned = await replay(
              ['adaptive-plan', currentCampaign.draft.id, currentRevision, capturedFingerprint],
              (key) =>
                createDesignAdaptivePlan(
                  currentCampaign.draft.id,
                  { expectedRevision: currentRevision },
                  key,
                  signal,
                ),
            );
            signal.throwIfAborted();

            // Stale-response protection: never let an outdated preparation response overwrite newer edits.
            if (
              planPrepSeqRef.current !== mySeq
              || configFingerprintRef.current !== capturedFingerprint
            ) {
              return null;
            }

            client.setQueryData(adaptivePlanQueryKey, planned);
            const allCompiled =
              Array.isArray(planned.imagePlans)
              && planned.imagePlans.length > 0
              && planned.imagePlans.every((img) => {
                const match = planned.compiledPrompts?.find((c) => c.imageId === img.id);
                return Boolean(match && typeof match.prompt === 'string' && match.prompt.trim().length > 0);
              });

            if (
              planned.status === 'PLAN_FAILED'
              || !planned.planId
              || !planned.planDigest
              || !allCompiled
            ) {
              throw new PublicApiError({
                code: 'ADAPTIVE_PLAN_FAILED',
                message:
                  planned.errorMessage
                  || 'Không thể xây dựng kế hoạch sáng tạo và biên dịch đầy đủ prompt từ cấu hình hiện tại.',
              });
            }

            currentCampaign = {
              ...currentCampaign,
              draft: { ...currentCampaign.draft, revision: planned.draftRevision },
            };
            client.setQueryData(campaignKey, currentCampaign);
            setOneClickStatus(IDLE_ONE_CLICK_STATUS);
            return planned;
          } finally {
            setAdaptivePlanning(false);
          }
        } catch (cause) {
          if (
            planPrepSeqRef.current !== mySeq
            || configFingerprintRef.current !== capturedFingerprint
          ) {
            return null;
          }
          const stageMessage =
            activeStage === 'SAVING_CONFIG'
              ? 'Không thể lưu cấu hình sáng tạo.'
              : 'Không thể xây dựng kế hoạch sáng tạo và biên dịch prompt.';
          const detail = designMessage(cause, stageMessage);
          const combined = detail === stageMessage ? stageMessage : `${stageMessage} ${detail}`;
          setStep2Error(combined);
          setOneClickStatus({ stage: 'FAILED', failedStage: activeStage, message: combined });
          throw cause;
        }
      }, 'Không thể xây dựng kế hoạch sáng tạo.');

      return prepared ?? null;
    } finally {
      planningInFlightRef.current = false;
      if (planPrepSeqRef.current === mySeq) {
        setAdaptivePlanning(false);
        setOneClickStatus((cur) => (cur.stage === 'FAILED' ? cur : IDLE_ONE_CLICK_STATUS));
      }
    }
  }, [
    campaign,
    ids.projectId,
    canSaveAdaptiveConfiguration,
    adaptivePlanning,
    adaptiveConfig,
    adaptiveDirty,
    selectedThemeId,
    imageCount,
    aspectRatio,
    humanPresence,
    trimmedBrief,
    includeContent,
    currentApprovedProfileId,
    run,
    replay,
    client,
    adaptiveQueryKey,
    adaptivePlanQueryKey,
    campaignKey,
    draft,
  ]);

  const runAdaptivePlanning = prepareAdaptivePlan;

  const approveAndGenerateAdaptivePlan = useCallback(async (): Promise<DesignAcceptedDto | null> => {
    if (
      !campaign
      || !adaptivePlan
      || !preparedPlanReadiness.readyForApproval
      || !adaptivePlan.planId
      || !adaptivePlan.planDigest
      || adaptiveGenerating
      || adaptivePlanConfirming
      || planningInFlightRef.current
      || generatingInFlightRef.current
    ) {
      return null;
    }

    const reviewedPlanId = adaptivePlan.planId;
    const reviewedPlanDigest = adaptivePlan.planDigest;
    const initialStage: Exclude<AdaptiveOneClickStage, 'IDLE' | 'FAILED'> =
      adaptivePlan.status === 'PLAN_CONFIRMED' ? 'SUBMITTING_GENERATION' : 'CONFIRMING_PLAN';

    generatingInFlightRef.current = true;
    setStep2Error(null);
    setOneClickStatus({ stage: initialStage, failedStage: null, message: null });

    let activeStage: Exclude<AdaptiveOneClickStage, 'IDLE' | 'FAILED'> = initialStage;

    try {
      const accepted = await run(async (signal) => {
        let currentCampaign = campaign;
        let currentRevision = Math.max(campaign.draft.revision, adaptivePlan.draftRevision);
        let confirmedPlan = adaptivePlan;

        try {
          if (confirmedPlan.status !== 'PLAN_CONFIRMED') {
            activeStage = 'CONFIRMING_PLAN';
            setOneClickStatus({ stage: 'CONFIRMING_PLAN', failedStage: null, message: null });
            setAdaptivePlanConfirming(true);
            try {
              const confirmed = await replay(
                ['adaptive-plan-confirm', currentCampaign.draft.id, reviewedPlanId, reviewedPlanDigest],
                (key) =>
                  confirmDesignAdaptivePlan(
                    currentCampaign.draft.id,
                    {
                      expectedRevision: currentRevision,
                      planId: reviewedPlanId,
                      expectedPlanDigest: reviewedPlanDigest,
                    },
                    key,
                    signal,
                  ),
              );
              signal.throwIfAborted();
              client.setQueryData(adaptivePlanQueryKey, confirmed);
              if (
                confirmed.status !== 'PLAN_CONFIRMED'
                || !confirmed.planId
                || !confirmed.planRevision
                || !confirmed.planDigest
                || confirmed.planDigest !== reviewedPlanDigest
              ) {
                throw new PublicApiError({
                  code: 'ADAPTIVE_PLAN_CONFIRM_FAILED',
                  message: 'Kế hoạch đã thay đổi trước khi xác nhận. Vui lòng xem lại và thử lại.',
                });
              }
              confirmedPlan = confirmed;
              currentRevision = confirmed.draftRevision;
              currentCampaign = {
                ...currentCampaign,
                draft: { ...currentCampaign.draft, revision: currentRevision },
              };
              client.setQueryData(campaignKey, currentCampaign);
            } finally {
              setAdaptivePlanConfirming(false);
            }
          }

          activeStage = 'SUBMITTING_GENERATION';
          setOneClickStatus({ stage: 'SUBMITTING_GENERATION', failedStage: null, message: null });
          setAdaptiveGenerating(true);
          try {
            const receipt = await replay(
              [
                'adaptive-generate',
                currentCampaign.draft.id,
                currentRevision,
                confirmedPlan.planId!,
                confirmedPlan.planRevision!,
                confirmedPlan.planDigest!,
              ],
              (key) =>
                generateDesignAdaptiveCampaign(
                  currentCampaign.draft.id,
                  {
                    expectedRevision: currentRevision,
                    planId: confirmedPlan.planId!,
                    expectedPlanRevision: confirmedPlan.planRevision!,
                    expectedPlanDigest: confirmedPlan.planDigest!,
                  },
                  key,
                  signal,
                ),
            );
            signal.throwIfAborted();
            watch(receipt);
            await client.invalidateQueries({ queryKey: campaignKey });
            await client.invalidateQueries({
              queryKey: ['design-adaptive-execution', subject, currentCampaign.draft.id],
            });
            setOneClickStatus(IDLE_ONE_CLICK_STATUS);
            return receipt;
          } finally {
            setAdaptiveGenerating(false);
          }
        } catch (cause) {
          const stageMessage =
            activeStage === 'CONFIRMING_PLAN'
              ? 'Không thể xác nhận kế hoạch chiến dịch.'
              : 'Không thể gửi yêu cầu tạo bộ ảnh quảng cáo.';
          const detail = designMessage(cause, stageMessage);
          const combined = detail === stageMessage ? stageMessage : `${stageMessage} ${detail}`;
          setStep2Error(combined);
          setOneClickStatus({ stage: 'FAILED', failedStage: activeStage, message: combined });
          throw cause;
        }
      }, 'Không thể xác nhận và tạo bộ ảnh quảng cáo.');

      return accepted ?? null;
    } finally {
      generatingInFlightRef.current = false;
      setAdaptivePlanConfirming(false);
      setAdaptiveGenerating(false);
    }
  }, [
    campaign,
    adaptivePlan,
    preparedPlanReadiness.readyForApproval,
    adaptiveGenerating,
    adaptivePlanConfirming,
    run,
    replay,
    watch,
    client,
    adaptivePlanQueryKey,
    campaignKey,
    subject,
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
      || generatingInFlightRef.current
    ) {
      return null;
    }
    generatingInFlightRef.current = true;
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
      generatingInFlightRef.current = false;
      setAdaptiveGenerating(false);
    }
  }, [campaign, adaptivePlan, adaptiveGenerating, run, replay, watch, client, campaignKey, subject]);

  const clearOneClickStatus = useCallback(() => {
    if (!oneClickInFlightRef.current) {
      setOneClickStatus(IDLE_ONE_CLICK_STATUS);
    }
  }, []);

  const isOneClickBusy =
    oneClickStatus.stage === 'SAVING_CONFIG'
    || oneClickStatus.stage === 'PLANNING'
    || oneClickStatus.stage === 'CONFIRMING_PLAN'
    || oneClickStatus.stage === 'SUBMITTING_GENERATION';

  const runOneClickAdaptiveGeneration = useCallback(async (): Promise<DesignAcceptedDto | null> => {
    if (
      !campaign
      || !ids.projectId
      || !canSaveAdaptiveConfiguration
      || oneClickInFlightRef.current
      || planningInFlightRef.current
      || generatingInFlightRef.current
    ) {
      return null;
    }

    const needsConfigSave = !adaptiveConfig || adaptiveDirty;
    const existingPlanUsable = Boolean(
      !needsConfigSave
      && adaptivePlan
      && adaptivePlan.status !== 'NOT_PLANNED'
      && adaptivePlan.status !== 'PLAN_FAILED'
      && adaptivePlan.compatibilityStatus === 'CURRENT'
      && Array.isArray(adaptivePlan.imagePlans)
      && adaptivePlan.imagePlans.length > 0
      && adaptivePlan.planId
      && adaptivePlan.planDigest,
    );
    const initialStage: Exclude<AdaptiveOneClickStage, 'IDLE' | 'FAILED'> =
      needsConfigSave
        ? 'SAVING_CONFIG'
        : !existingPlanUsable
          ? 'PLANNING'
          : adaptivePlan!.status !== 'PLAN_CONFIRMED'
            ? 'CONFIRMING_PLAN'
            : 'SUBMITTING_GENERATION';

    oneClickInFlightRef.current = true;
    setOneClickStatus({ stage: initialStage, failedStage: null, message: null });

    let activeStage: Exclude<AdaptiveOneClickStage, 'IDLE' | 'FAILED'> = initialStage;

    try {
      const accepted = await run(async (signal) => {
        let currentRevision = campaign.draft.revision;
        let currentCampaign = campaign;
        let currentPlan: DesignAdaptiveCampaignPlanDto | null = existingPlanUsable ? adaptivePlan : null;

        try {
          if (needsConfigSave) {
            activeStage = 'SAVING_CONFIG';
            setOneClickStatus({ stage: 'SAVING_CONFIG', failedStage: null, message: null });
            setAdaptiveSaving(true);
            try {
              const savedConfig = await saveDesignAdaptiveConfiguration(
                currentCampaign.draft.id,
                {
                  expectedRevision: currentRevision,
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
              currentRevision = savedConfig.draftRevision;
              currentCampaign = {
                ...currentCampaign,
                draft: {
                  ...currentCampaign.draft,
                  revision: savedConfig.draftRevision,
                  settings: {
                    ...currentCampaign.draft.settings,
                    themeId: savedConfig.themeId,
                    includeContent: savedConfig.includeContent,
                  },
                },
              };
              client.setQueryData(adaptiveQueryKey, savedConfig);
              client.setQueryData(campaignKey, currentCampaign);
              draft.setSettingsBase({
                ...currentCampaign.draft.settings,
                themeId: savedConfig.themeId,
                includeContent: savedConfig.includeContent,
              });
              currentPlan = null;
            } finally {
              setAdaptiveSaving(false);
            }
          }

          if (!currentPlan) {
            activeStage = 'PLANNING';
            setOneClickStatus({ stage: 'PLANNING', failedStage: null, message: null });
            planningInFlightRef.current = true;
            setAdaptivePlanning(true);
            try {
              const planned = await replay(
                ['adaptive-plan', currentCampaign.draft.id, currentRevision],
                (key) =>
                  createDesignAdaptivePlan(
                    currentCampaign.draft.id,
                    { expectedRevision: currentRevision },
                    key,
                    signal,
                  ),
              );
              signal.throwIfAborted();
              client.setQueryData(adaptivePlanQueryKey, planned);
              if (
                planned.status === 'PLAN_FAILED'
                || !planned.planId
                || !planned.planDigest
                || !Array.isArray(planned.imagePlans)
                || planned.imagePlans.length === 0
              ) {
                throw new PublicApiError({
                  code: 'ADAPTIVE_PLAN_FAILED',
                  message: 'Không thể lập kế hoạch ảnh hợp lệ từ cấu hình hiện tại.',
                });
              }
              currentPlan = planned;
              currentRevision = planned.draftRevision;
              currentCampaign = {
                ...currentCampaign,
                draft: { ...currentCampaign.draft, revision: currentRevision },
              };
              client.setQueryData(campaignKey, currentCampaign);
            } finally {
              planningInFlightRef.current = false;
              setAdaptivePlanning(false);
            }
          }

          if (currentPlan.status !== 'PLAN_CONFIRMED') {
            activeStage = 'CONFIRMING_PLAN';
            setOneClickStatus({ stage: 'CONFIRMING_PLAN', failedStage: null, message: null });
            setAdaptivePlanConfirming(true);
            try {
              const confirmed = await replay(
                ['adaptive-plan-confirm', currentCampaign.draft.id, currentPlan.planId!, currentPlan.planDigest!],
                (key) =>
                  confirmDesignAdaptivePlan(
                    currentCampaign.draft.id,
                    {
                      expectedRevision: currentRevision,
                      planId: currentPlan!.planId!,
                      expectedPlanDigest: currentPlan!.planDigest!,
                    },
                    key,
                    signal,
                  ),
              );
              signal.throwIfAborted();
              client.setQueryData(adaptivePlanQueryKey, confirmed);
              if (
                confirmed.status !== 'PLAN_CONFIRMED'
                || !confirmed.planId
                || !confirmed.planRevision
                || !confirmed.planDigest
                || !Array.isArray(confirmed.imagePlans)
              ) {
                throw new PublicApiError({
                  code: 'ADAPTIVE_PLAN_CONFIRM_FAILED',
                  message: 'Kế hoạch chiến dịch chưa ở trạng thái đã xác nhận.',
                });
              }
              currentPlan = confirmed;
              currentRevision = confirmed.draftRevision;
              currentCampaign = {
                ...currentCampaign,
                draft: { ...currentCampaign.draft, revision: currentRevision },
              };
              client.setQueryData(campaignKey, currentCampaign);
            } finally {
              setAdaptivePlanConfirming(false);
            }
          }

          activeStage = 'SUBMITTING_GENERATION';
          setOneClickStatus({ stage: 'SUBMITTING_GENERATION', failedStage: null, message: null });
          generatingInFlightRef.current = true;
          setAdaptiveGenerating(true);
          try {
            const receipt = await replay(
              [
                'adaptive-generate',
                currentCampaign.draft.id,
                currentRevision,
                currentPlan.planId,
                currentPlan.planRevision,
                currentPlan.planDigest,
              ],
              (key) =>
                generateDesignAdaptiveCampaign(
                  currentCampaign.draft.id,
                  {
                    expectedRevision: currentRevision,
                    planId: currentPlan!.planId!,
                    expectedPlanRevision: currentPlan!.planRevision!,
                    expectedPlanDigest: currentPlan!.planDigest!,
                  },
                  key,
                  signal,
                ),
            );
            signal.throwIfAborted();
            watch(receipt);
            await client.invalidateQueries({ queryKey: campaignKey });
            await client.invalidateQueries({
              queryKey: ['design-adaptive-execution', subject, currentCampaign.draft.id],
            });
            setOneClickStatus(IDLE_ONE_CLICK_STATUS);
            return receipt;
          } finally {
            generatingInFlightRef.current = false;
            setAdaptiveGenerating(false);
          }
        } catch (cause) {
          if (!signal.aborted) {
            const stagePrefix: Record<Exclude<AdaptiveOneClickStage, 'IDLE' | 'FAILED'>, string> = {
              SAVING_CONFIG: 'Không thể lưu cấu hình chiến dịch.',
              PLANNING: 'Không thể lập kế hoạch sáng tạo.',
              CONFIRMING_PLAN: 'Không thể xác nhận kế hoạch chiến dịch.',
              SUBMITTING_GENERATION: 'Không thể bắt đầu tạo bộ ảnh quảng cáo.',
            };
            const detail = designMessage(cause);
            setOneClickStatus({
              stage: 'FAILED',
              failedStage: activeStage,
              message: `${stagePrefix[activeStage]} ${detail}`,
            });
          }
          throw cause;
        }
      });

      return accepted ?? null;
    } finally {
      oneClickInFlightRef.current = false;
    }
  }, [
    campaign,
    ids.projectId,
    canSaveAdaptiveConfiguration,
    adaptiveConfig,
    adaptiveDirty,
    adaptivePlan,
    run,
    selectedThemeId,
    imageCount,
    aspectRatio,
    humanPresence,
    trimmedBrief,
    includeContent,
    currentApprovedProfileId,
    client,
    adaptiveQueryKey,
    adaptivePlanQueryKey,
    campaignKey,
    draft,
    replay,
    watch,
    subject,
  ]);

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

  const previewAdaptiveImageRefinement = useCallback(async (
    slotId: string,
    payload: DesignAdaptiveAssetRefinePreviewInputDto,
    signal?: AbortSignal,
  ): Promise<DesignAdaptiveAssetRefinePreviewDto | null> => {
    if (!campaign || !adaptiveExecution) return null;
    const targetItem = adaptiveExecution.items.find((item) => item.slotId === slotId);
    if (!targetItem) return null;
    return previewDesignAdaptiveAssetRefinement(
      {
        campaignId: campaign.draft.id,
        generationId: adaptiveExecution.generationId,
        slotId,
      },
      {
        sourceOutputAssetVersionId:
          payload.sourceOutputAssetVersionId ?? targetItem.selectedVersionId ?? null,
        userReportedIssue: payload.userReportedIssue,
      },
      signal,
    );
  }, [campaign, adaptiveExecution]);

  const refineAdaptiveImage = useCallback(async (
    slotId: string,
    payload: Omit<DesignAdaptiveAssetRefineInputDto, 'expectedSlotRevision'>,
  ) => {
    if (!campaign || !adaptiveExecution) return null;
    const targetItem = adaptiveExecution.items.find((item) => item.slotId === slotId);
    if (!targetItem || !targetItem.canRefine) return null;
    const resolvedSourceVersionId =
      payload.sourceOutputAssetVersionId ?? targetItem.selectedVersionId ?? null;
    const accepted = await run(async (signal) => {
      const receipt = await replay(
        buildAdaptiveRefineReplayKey({
          campaignId: campaign.draft.id,
          generationId: adaptiveExecution.generationId,
          slotId,
          slotRevision: targetItem.slotRevision,
          refinementIntent: payload.refinementIntent,
          sourceOutputAssetVersionId: resolvedSourceVersionId ?? '',
          userReportedIssue: payload.userReportedIssue ?? null,
        }),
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
              sourceOutputAssetVersionId: resolvedSourceVersionId,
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
    if (!campaign || !adaptiveExecution || contentInFlightRef.current) return false;
    contentInFlightRef.current = true;
    const controller = new AbortController();
    contentAbortRef.current = controller;
    setContentSubmitting(true);
    setContentError(null);
    try {
      const expectedVersion = contentHistory?.latestVersion ?? 0;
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
            controller.signal,
          ),
      );
      controller.signal.throwIfAborted();
      watch(receipt);
      await client.invalidateQueries({ queryKey: contentHistoryQueryKey });
      await client.invalidateQueries({ queryKey: campaignKey });
      return true;
    } catch (cause) {
      if (!controller.signal.aborted) {
        const code = cause instanceof PublicApiError ? cause.code : null;
        if (cause instanceof PublicApiError && cause.code === 'DESIGN_REVISION_CONFLICT') {
          await client.invalidateQueries({ queryKey: contentHistoryQueryKey });
        }
        setContentError(formatContentFailureMessage(code));
      }
      return false;
    } finally {
      if (contentAbortRef.current === controller) {
        contentAbortRef.current = null;
      }
      contentInFlightRef.current = false;
      setContentSubmitting(false);
    }
  }, [campaign, adaptiveExecution, contentHistory?.latestVersion, replay, watch, client, contentHistoryQueryKey, campaignKey]);

  const saveAdaptiveContent = useCallback(async (fields: {
    readonly headline: string;
    readonly caption: string;
    readonly cta: string;
    readonly hashtags: string[];
  }): Promise<boolean> => {
    if (!campaign || !adaptiveExecution || contentInFlightRef.current) return false;
    contentInFlightRef.current = true;
    const controller = new AbortController();
    contentAbortRef.current = controller;
    setContentSaving(true);
    setContentError(null);
    try {
      const expectedVersion = contentHistory?.latestVersion ?? 0;
      await replay(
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
            controller.signal,
          ),
      );
      controller.signal.throwIfAborted();
      await client.invalidateQueries({ queryKey: contentHistoryQueryKey });
      await client.invalidateQueries({ queryKey: campaignKey });
      return true;
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause instanceof PublicApiError && cause.code === 'DESIGN_REVISION_CONFLICT') {
          await client.invalidateQueries({ queryKey: contentHistoryQueryKey });
          setContentError(formatContentFailureMessage(cause.code));
        } else if (cause instanceof PublicApiError && (cause.status === 422 || cause.code === 'DESIGN_FACT_NOT_PERMITTED')) {
          setContentError('Nội dung chứa tuyên bố chưa được xác nhận, liên kết/giá tiền không hợp lệ hoặc hashtag trùng lặp.');
        } else {
          const code = cause instanceof PublicApiError ? cause.code : null;
          setContentError(formatContentFailureMessage(code));
        }
      }
      return false;
    } finally {
      if (contentAbortRef.current === controller) {
        contentAbortRef.current = null;
      }
      contentInFlightRef.current = false;
      setContentSaving(false);
    }
  }, [campaign, adaptiveExecution, contentHistory?.latestVersion, replay, client, contentHistoryQueryKey, campaignKey]);

  const selectAdaptiveContentVersion = useCallback(async (contentVersionId: string): Promise<boolean> => {
    if (!campaign || !adaptiveExecution || contentInFlightRef.current) return false;
    contentInFlightRef.current = true;
    const controller = new AbortController();
    contentAbortRef.current = controller;
    setContentSaving(true);
    setContentError(null);
    try {
      const expectedVersion = contentHistory?.latestVersion ?? 0;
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
            controller.signal,
          ),
      );
      controller.signal.throwIfAborted();
      client.setQueryData(contentHistoryQueryKey, nextHistory);
      await client.invalidateQueries({ queryKey: campaignKey });
      return true;
    } catch (cause) {
      if (!controller.signal.aborted) {
        const code = cause instanceof PublicApiError ? cause.code : null;
        setContentError(formatContentFailureMessage(code));
      }
      return false;
    } finally {
      if (contentAbortRef.current === controller) {
        contentAbortRef.current = null;
      }
      contentInFlightRef.current = false;
      setContentSaving(false);
    }
  }, [campaign, adaptiveExecution, contentHistory?.latestVersion, replay, client, contentHistoryQueryKey, campaignKey]);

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
    productIntelligence:
      intelligenceQuery.data
      && intelligenceQuery.data.campaignId === campaignIdForQueries
      && intelligenceQuery.data.analysisId === analysisIdForIntel
        ? intelligenceQuery.data
        : null,
    productIntelligenceLoading: Boolean(
      enabled && campaignIdForQueries && analysisIdForIntel && intelligenceQuery.isPending,
    ),
    productIntelligenceError: Boolean(
      enabled && campaignIdForQueries && analysisIdForIntel && intelligenceQuery.isError,
    ),
    refetchProductIntelligence: () => intelligenceQuery.refetch(),
    confirmedProductIntelligence:
      confirmedIntelligenceQuery.data
      && confirmedIntelligenceQuery.data.campaignId === campaignIdForQueries
        ? confirmedIntelligenceQuery.data
        : null,
    confirmedProductIntelligenceLoading: Boolean(
      enabled && campaignIdForQueries && pinnedVisualProfileId && confirmedIntelligenceQuery.isPending,
    ),
    confirmedProductIntelligenceError: Boolean(
      enabled
      && campaignIdForQueries
      && pinnedVisualProfileId
      && confirmedIntelligenceQuery.isError
      && !(confirmedIntelligenceQuery.error instanceof PublicApiError && confirmedIntelligenceQuery.error.status === 404),
    ),
    confirmedProductIntelligenceUnavailable: Boolean(
      enabled
      && campaignIdForQueries
      && pinnedVisualProfileId
      && confirmedIntelligenceQuery.isError
      && confirmedIntelligenceQuery.error instanceof PublicApiError
      && confirmedIntelligenceQuery.error.status === 404,
    ),
    refetchConfirmedProductIntelligence: () => confirmedIntelligenceQuery.refetch(),
    adaptiveConfig,
    adaptiveLoading: adaptiveConfigQuery.isLoading,
    adaptiveSaving,
    adaptiveDirty,
    adaptivePlan,
    adaptivePlanning,
    adaptivePlanConfirming,
    preparedPlanReadiness,
    step2Error,
    adaptiveExecution,
    adaptiveExecutionLoading: Boolean(
      enabled
      && campaignIdForQueries
      && activeGenerationIdForExecution
      && input.step === 'campaign'
      && (adaptiveExecutionQuery.isPending || adaptiveExecutionQuery.isFetching),
    ),
    adaptiveGenerating,
    oneClickStatus,
    isOneClickBusy,
    clearOneClickStatus,
    prepareAdaptivePlan,
    approveAndGenerateAdaptivePlan,
    runOneClickAdaptiveGeneration,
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
    previewAdaptiveImageRefinement,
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
