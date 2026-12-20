import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelDesignJob,
  readDesignProductIntelligence,
  retryDesignJob,
  type DesignAcceptedDto,
  type DesignJobDto,
} from '@/api/design-generation';
import { PublicApiError } from '@/api/client';
import type { CreativeThemeId, DesignProductProfile } from '../model/types';
import { isDesignBackendMode, readPersistedLiveDesignIds, writePersistedLiveDesignIds,
  type PersistedLiveDesignIds } from '../services/live/mode-config';
import { designMessage } from '../services/live/commands';
import { mapLiveCampaignSnapshot, mapLiveDeliveryToAssets, mapLiveJobProgress } from '../services/live/response-mapper';
import { submitLiveGeneration, syncLiveDirectionDraft, type RequestedWireRole } from '../services/live/workflow-actions';
import { useDesignArtifacts } from './use-design-artifacts';
import { useDesignGenerationJob, isRunning } from './use-design-generation-job';
import { useLiveCommand } from './use-live-command';
import { useDesignDraft } from './use-design-draft';
import { useDesignDelivery } from './use-design-delivery';

interface StudioInput {
  subject: string;
  projectId: string | null;
  generationId: string | null;
  step?: string;
  product: DesignProductProfile;
  selectedThemeId: CreativeThemeId;
  requestedRoles: RequestedWireRole[];
  includeContent: boolean;
  customTitle: string | null;
}

export function useDesignLiveController(input: StudioInput) {
  const enabled = isDesignBackendMode();
  const { subject, selectedThemeId, requestedRoles, includeContent, customTitle } = input;
  const client = useQueryClient();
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
  const campaignIdForIntel = campaign?.draft.id ?? null;
  const analysisIdForIntel = campaign?.analysis?.id ?? null;
  const intelligenceQuery = useQuery({
    queryKey: ['design-product-intelligence', subject, campaignIdForIntel, analysisIdForIntel],
    queryFn: ({ signal }) =>
      readDesignProductIntelligence(campaignIdForIntel!, analysisIdForIntel!, signal),
    enabled: Boolean(enabled && campaignIdForIntel && analysisIdForIntel),
    staleTime: 60_000,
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
  const [acknowledged, acknowledge] = useState('');
  const [syncing, setSyncing] = useState(false);
  const settings = campaign?.draft.settings;
  const digest = campaign?.eligibility.digest;
  const directionSaved = settings && settings.themeId === selectedThemeId &&
    settings.requestedRoles.join(',') === requestedRoles.join(',') && settings.includeContent === includeContent;
  const changedElsewhere = Boolean(draft.settingsBase && settings && !directionSaved && (
    draft.settingsBase.themeId !== settings.themeId ||
    draft.settingsBase.requestedRoles.join(',') !== settings.requestedRoles.join(',') ||
    draft.settingsBase.includeContent !== settings.includeContent
  ));
  const needsFallback = campaign?.eligibility.assignments.some(a => a.status === 'FALLBACK');
  const packagingFallbackAccepted = !!digest && digest === acknowledged;
  const active = observer.jobs.some(isRunning) || Boolean(campaign?.activeJobIds.some(id =>
    !observer.jobs.some(item => item.id === id)));
  const onHold = observer.jobs.some(item => item.error?.code === 'DESIGN_WORKER_OUTCOME_UNKNOWN');
  const canGenerate = Boolean(campaign && draft.ready && draft.initialized && directionSaved && !busy && !active && !syncing
    && !conflict && !onHold && !observer.isPollingError && !observer.campaignError && !campaign.eligibility.assignments.some(a => a.status === 'INELIGIBLE')
    && (!needsFallback || packagingFallbackAccepted));

  const sync = useCallback(async () => {
    if (!campaign || !ids.projectId || changedElsewhere) return;
    setSyncing(true);
    const projectId = ids.projectId;
    await run(async signal => {
      const synced = await syncLiveDirectionDraft({
        projectId, campaign, themeId: selectedThemeId, requestedRoles, includeContent,
        title: customTitle ?? undefined, signal,
      });
      signal.throwIfAborted();
      draft.setSettingsBase(synced.draft.settings);
      client.setQueryData(campaignKey, { ...synced, generation: campaign.generation ?? synced.generation });
    }, 'Không thể lưu lựa chọn phong cách.');
    setSyncing(false);
  }, [campaign, changedElsewhere, draft, ids.projectId, run, selectedThemeId, requestedRoles, includeContent, customTitle, client, campaignKey]);
  const lastDirectionAttempt = useRef<string>();
  const syncRef = useRef(sync);
  syncRef.current = sync;
  const desired = JSON.stringify([selectedThemeId, requestedRoles, includeContent]);
  useEffect(() => {
    if (directionSaved) {
      lastDirectionAttempt.current = undefined;
      return;
    }
    if (onHold || changedElsewhere || input.step !== 'direction' || !draft.ready || !draft.initialized
        || busy || active || conflict || lastDirectionAttempt.current === desired) return;
    const timer = setTimeout(() => {
      lastDirectionAttempt.current = desired;
      void syncRef.current();
    }, 250);
    return () => clearTimeout(timer);
  }, [onHold, changedElsewhere, input.step, desired, draft.ready, draft.initialized, directionSaved, busy, active, conflict]);

  const generateCampaign = () => run(async signal => {
    if (!ids.projectId || !campaign || !canGenerate) return;
    const { accepted } = await replay(['generate', campaign.draft.id, campaign.draft.revision, digest, desired],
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
  const liveError = error ?? (observer.campaignError ? `Không thể tải chiến dịch. ${designMessage(observer.campaignError)}` : null)
    ?? (changedElsewhere ? 'Phong cách hoặc bộ ảnh đã thay đổi ở phiên khác. Lựa chọn của bạn chưa được lưu.' : null);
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
    ...draft, isBackendMode: enabled, ids, campaign, productIntelligence: intelligenceQuery.data ?? null, job, analysisJob, delivery, states,
    liveAssets, liveProgress, liveSnapshot, liveError, active, onHold, changeJob, generateCampaign, canGenerate,
    isHydrating: observer.isHydrating, isAnalysisJobLoading: observer.isAnalysisJobLoading,
    isPollingError: observer.isPollingError, busy, syncing, link,
    directionUnsaved: !directionSaved && lastDirectionAttempt.current === desired,
    packagingFallbackAccepted, setPackagingFallbackAccepted: (value: boolean) => acknowledge(value ? digest ?? '' : ''),
    reload: observer.reload, conflict: conflict || changedElsewhere,
    dismiss: () => {
      if (changedElsewhere && settings) {
        lastDirectionAttempt.current = undefined;
        draft.setSettingsBase(settings);
      }
      command.clearConflict();
      command.setError(null);
    },
    cancelActiveJob: () => job && changeJob(job, false),
  };
}
