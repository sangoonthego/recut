import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelDesignJob,
  readDesignCampaign,
  readDesignJob,
  type DesignCampaignDto,
  type DesignJobDto,
} from '@/api/design-generation';
import { normalizeUnknownError } from '@/api/errors';
import type { PersistedLiveDesignIds } from '../services/live/mode-config';

const POLL_INTERVAL_MS = 2_500;
const TERMINAL_JOB_STATES = new Set<DesignJobDto['state']>([
  'SUCCEEDED',
  'FAILED_FINAL',
  'FAILED_RETRYABLE',
  'CANCELLED',
]);

export function makeDesignIdempotencyKey(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().replace(/-/g, '')
    : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 120);
}

export interface UseDesignGenerationJobInput {
  readonly enabled: boolean;
  readonly ids: PersistedLiveDesignIds;
  readonly updateIds: (next: Partial<PersistedLiveDesignIds>) => void;
  readonly onError: (message: string) => void;
}

export function useDesignGenerationJob(input: UseDesignGenerationJobInput) {
  const { enabled, ids, updateIds, onError } = input;
  const queryClient = useQueryClient();
  const [cancelling, setCancelling] = useState(false);
  const lastSyncedCompletedRef = useRef(-1);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const campaignQuery = useQuery<DesignCampaignDto>({
    queryKey: ['design-generation', 'campaign', ids.projectId, ids.activeGenerationId],
    enabled: enabled && Boolean(ids.projectId),
    queryFn: ({ signal }) =>
      readDesignCampaign(ids.projectId!, ids.activeGenerationId ?? undefined, signal),
    retry: 1,
  });

  const campaign = campaignQuery.data ?? null;

  useEffect(() => {
    if (!enabled || !campaignQuery.isError) return;
    onErrorRef.current(normalizeUnknownError(campaignQuery.error).message);
  }, [enabled, campaignQuery.isError, campaignQuery.error]);

  // Recover active job and generation identifiers from server campaign after browser refresh.
  useEffect(() => {
    if (!enabled || !campaign) return;
    const recoveredJobId = campaign.activeJobIds[0] ?? campaign.generation?.jobId ?? null;
    if (recoveredJobId && recoveredJobId !== ids.activeJobId) {
      updateIds({
        campaignId: campaign.draft.id,
        activeJobId: recoveredJobId,
        activeGenerationId: campaign.generation?.id ?? ids.activeGenerationId,
      });
    }
  }, [enabled, campaign, ids.activeJobId, ids.activeGenerationId, updateIds]);

  const jobQuery = useQuery<DesignJobDto>({
    queryKey: ['design-generation', 'job', ids.activeJobId],
    enabled: enabled && Boolean(ids.activeJobId),
    queryFn: ({ signal }) => readDesignJob(ids.activeJobId!, signal),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return POLL_INTERVAL_MS;
      return TERMINAL_JOB_STATES.has(data.state) ? false : POLL_INTERVAL_MS;
    },
    retry: 2,
  });

  const job = jobQuery.data ?? null;
  const completedCount = (job?.progress?.ready ?? 0) + (job?.progress?.reviewRequired ?? 0);

  // Trigger progressive campaign reload whenever another asset finishes or the job settles.
  useEffect(() => {
    if (!enabled || !ids.projectId || !job) return;
    if (completedCount !== lastSyncedCompletedRef.current || TERMINAL_JOB_STATES.has(job.state)) {
      lastSyncedCompletedRef.current = completedCount;
      void queryClient.invalidateQueries({
        queryKey: ['design-generation', 'campaign', ids.projectId],
      });
    }
  }, [enabled, ids.projectId, job, completedCount, queryClient]);

  const resetProgressSync = useCallback(() => {
    lastSyncedCompletedRef.current = -1;
  }, []);

  const cancelActiveJob = useCallback(async (): Promise<void> => {
    if (!ids.activeJobId || cancelling) return;
    setCancelling(true);
    try {
      await cancelDesignJob(ids.activeJobId, makeDesignIdempotencyKey('can'));
      await queryClient.invalidateQueries({ queryKey: ['design-generation', 'job', ids.activeJobId] });
      if (ids.projectId) {
        await queryClient.invalidateQueries({
          queryKey: ['design-generation', 'campaign', ids.projectId],
        });
      }
    } catch (err) {
      onErrorRef.current(normalizeUnknownError(err).message);
    } finally {
      setCancelling(false);
    }
  }, [ids.activeJobId, ids.projectId, cancelling, queryClient]);

  return {
    campaign,
    job,
    isHydrating: enabled && Boolean(ids.projectId) && campaignQuery.isLoading,
    isPollingError: jobQuery.isError,
    cancelling,
    cancelActiveJob,
    resetProgressSync,
  };
}
