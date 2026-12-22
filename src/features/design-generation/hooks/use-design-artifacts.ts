import { useEffect, useRef, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import {
  fetchDesignArtifactBlob,
  type DesignAdaptiveGenerationExecutionDto,
  type DesignCampaignDto,
} from '@/api/design-generation';
import { fetchProductMediaBlob } from '@/api/product-media';
import { pending, published } from '../services/live/asset-access';
import { designMessage } from '../services/live/commands';
import type { LiveArtifactViewState } from '../services/live/response-mapper';

export function useDesignArtifacts(
  subject: string,
  campaign: DesignCampaignDto | null,
  adaptiveExecution?: DesignAdaptiveGenerationExecutionDto | null,
) {
  const delivery = campaign?.generation;
  const rawSources = [
    ...(campaign?.references ?? []).filter(ref => campaign?.draft.referenceIds.includes(ref.id))
      .map(ref => ({ id: ref.id, key: ['reference', ref.id, ref.sha256], read: fetchProductMediaBlob })),
    ...(delivery?.assets ?? []).flatMap(asset => [published(asset), pending(asset)])
      .flatMap(version => version ? [{
        id: version.artifact.id, key: ['image', delivery?.id, version.id, version.artifact.id, version.artifact.sha256],
        read: fetchDesignArtifactBlob,
      }] : []),
    ...(adaptiveExecution?.items ?? []).flatMap(item =>
      (item.versions ?? []).map(ver => ({
        id: ver.artifact.id,
        key: ['image', adaptiveExecution?.generationId, ver.versionId, ver.artifact.id, ver.artifact.sha256],
        read: fetchDesignArtifactBlob,
      })),
    ),
  ];
  const seenIds = new Set<string>();
  const sources = rawSources.filter((src) => {
    if (seenIds.has(src.id)) return false;
    seenIds.add(src.id);
    return true;
  });
  const blobs = useQueries({ queries: sources.map(source => ({
    queryKey: ['design-generation', subject, campaign?.draft.projectId, 'blob', campaign?.draft.id, ...source.key],
    queryFn: ({ signal }: { signal: AbortSignal }) => source.read(source.id, signal),
    retry: false,
    staleTime: 60_000,
    gcTime: 0,
  })) });
  const registry = useRef(new Map<Blob, string>());
  const [urls, setUrls] = useState(new Map<Blob,string>());
  useEffect(() => {
    const owned = registry.current;
    return () => {
      for (const url of owned.values()) URL.revokeObjectURL(url);
      owned.clear();
    };
  }, []);
  useEffect(() => {
    const active = new Set(blobs.flatMap(q => q.data && !q.isError ? [q.data] : []));
    const map = registry.current;
    let changed = false;
    for (const [blob, url] of map) {
      if (!active.has(blob)) { URL.revokeObjectURL(url); map.delete(blob); changed = true; }
    }
    for (const blob of active) {
      if (!map.has(blob)) { map.set(blob, URL.createObjectURL(blob)); changed = true; }
    }
    if (changed) setUrls(new Map(map));
  }, [blobs]);
  const states: Record<string, LiveArtifactViewState> = {};
  sources.forEach(({ id }, index) => {
    const q = blobs[index];
    states[id] = {
      loading: q.isLoading,
      objectUrl: q.data && !q.isError ? urls.get(q.data) : undefined,
      error: q.isError ? designMessage(q.error, 'Không thể tải ảnh. Hãy thử lại.') : undefined,
    };
  });
  return states;
}
