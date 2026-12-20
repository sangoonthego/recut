import { useCallback, useEffect, useRef } from 'react';
import { useQueries, useQuery, useQueryClient, queryOptions } from '@tanstack/react-query';
import { readDesignCampaign, readDesignJob, type DesignCampaignDto, type DesignJobDto } from '@/api/design-generation';
import { PublicApiError } from '@/api/client';
import type { PersistedLiveDesignIds } from '../services/live/mode-config';

export function isRunning(job?: DesignJobDto | null) {
  return job?.state === 'QUEUED' || job?.state === 'RUNNING' || job?.state === 'CANCEL_PENDING';
}

function transient(error: Error | null) {
  return error instanceof PublicApiError && (error.retryable || error.status === 429 || error.status === 503);
}

function preserveNewer(previous: DesignCampaignDto | undefined, next: DesignCampaignDto) {
  if (!previous || previous.draft.id !== next.draft.id) return next;
  if (previous.draft.revision > next.draft.revision) return previous;
  if (previous.generation && next.generation?.id === previous.generation.id
      && previous.generation.revision > next.generation.revision) {
    return { ...next, generation: previous.generation };
  }
  return next;
}

export function useDesignGenerationJob(enabled: boolean, subject: string, ids: PersistedLiveDesignIds) {
  const client = useQueryClient();
  const { projectId, activeGenerationId, activeJobId } = ids;
  const campaignKey = ['design-generation', subject, projectId, 'campaign', activeGenerationId] as const;
  const campaignQuery = useQuery({
    queryKey: campaignKey,
    enabled: enabled && Boolean(projectId),
    queryFn: async ({ signal }) => {
      const result = await readDesignCampaign(projectId!, activeGenerationId ?? undefined, signal);
      if (result.draft.projectId !== projectId || (ids.campaignId && result.draft.id !== ids.campaignId)
          || (activeGenerationId && result.generation && result.generation.id !== activeGenerationId)) {
        throw new PublicApiError({ code: 'BAD_RESPONSE' });
      }
      return result;
    },
    structuralSharing: (prev, next) => preserveNewer(prev as DesignCampaignDto | undefined, next as DesignCampaignDto),
    refetchOnWindowFocus: 'always',
    retry: (n, error) => n < 2 && transient(error),
  });
  const denied = campaignQuery.error instanceof PublicApiError && [401,403,404].includes(campaignQuery.error.status ?? 0);
  const campaign = enabled && !denied ? campaignQuery.data ?? null : null;
  const campaignId = campaign?.draft.id ?? ids.campaignId;
  const jobIds = Array.from(new Set([
    activeJobId, ...(campaign?.activeJobIds ?? []), campaign?.generation?.jobId, campaign?.analysisJobId,
  ].filter((id): id is string => Boolean(id))));
  const queries = useQueries({ queries: !enabled || !campaignId || denied ? [] : jobIds.map(id => queryOptions({
    queryKey: ['design-generation', subject, projectId, 'job', campaignId, id],
    queryFn: async ({ signal }) => {
      const data = await readDesignJob(id, signal);
      if (data.id !== id || data.campaignId !== campaignId) throw new PublicApiError({ code: 'BAD_RESPONSE' });
      return data;
    },
    structuralSharing: (prev, next) => {
      const older = prev as DesignJobDto | undefined;
      return older && older.revision > (next as DesignJobDto).revision ? older : next;
    },
    retry: false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    refetchInterval: query => {
      const { data, error, errorUpdateCount, dataUpdateCount } = query.state;
      if (error) {
        if (!transient(error)) return false;
        const details = error instanceof PublicApiError ? error.details : undefined;
        const hint = details && typeof details === 'object' && 'retryAfterMs' in details ? details.retryAfterMs : null;
        if (typeof hint === 'number' && Number.isFinite(hint)) return Math.max(1000, Math.min(60_000, hint));
        return Math.min(5000, 1000 * 2 ** Math.min(errorUpdateCount, 3));
      }
      if (data && !isRunning(data)) return false;
      return dataUpdateCount < 15 ? 1000 : 2500;
    },
  })) });
  const jobs = queries.flatMap(q => q.data ? [q.data] : []);
  const generationId = activeGenerationId ?? campaign?.generation?.id;
  const generationJobs = jobs.filter(j => j.generationId === generationId && j.operation !== 'ANALYSIS');
  const primary = generationJobs.find(j => j.operation === 'CAMPAIGN');
  const job = generationJobs.find(isRunning)
    ?? generationJobs.find(j => j.state === 'FAILED_RETRYABLE' || j.state === 'FAILED_FINAL')
    ?? primary ?? generationJobs[0] ?? null;
  const analysisJobId = campaign?.analysisJobId ?? activeJobId;
  const observedAnalysisJob = jobs.find(j => j.operation === 'ANALYSIS' && j.id === analysisJobId);
  const confirmedAt = campaign?.draft.profile?.confirmedAt;
  const supersededFailure = observedAnalysisJob && confirmedAt
    && (observedAnalysisJob.state === 'FAILED_RETRYABLE' || observedAnalysisJob.state === 'FAILED_FINAL')
    && Date.parse(observedAnalysisJob.updatedAt) <= Date.parse(confirmedAt);
  const analysisJob = supersededFailure ? undefined : observedAnalysisJob;
  const isAnalysisJobLoading = Boolean(campaign?.analysisJobId && !observedAnalysisJob);
  const signature = jobs.map(j => [j.id, j.revision, j.state, j.progress?.pending, j.contentStatus].join(':')).sort().join('|');
  const lastSync = useRef('');
  const refresh = useCallback(() => client.invalidateQueries({
    queryKey: ['design-generation', subject, projectId, 'campaign'],
  }), [client, subject, projectId]);
  useEffect(() => {
    if (signature && lastSync.current !== signature) {
      lastSync.current = signature;
      void refresh();
    }
  }, [signature, refresh]);

  return {
    campaign, job, primary, analysisJob, jobs, refresh, campaignKey,
    isHydrating: enabled && Boolean(projectId) && campaignQuery.isLoading,
    campaignError: campaignQuery.error, isAnalysisJobLoading,
    isPollingError: queries.some(q => q.isError),
    reload: () => client.invalidateQueries({ queryKey: ['design-generation', subject, projectId] }),
  };
}
