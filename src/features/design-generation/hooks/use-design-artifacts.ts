import { useCallback, useEffect, useRef, useState } from 'react';
import type { DesignCampaignDto } from '@/api/design-generation';
import { normalizeUnknownError } from '@/api/errors';
import { fetchProductMediaBlob } from '@/api/product-media';
import type { ProductReference } from '../model/types';
import { LiveArtifactLoader } from '../services/live/artifact-loader';
import type { LiveArtifactViewState } from '../services/live/response-mapper';

export interface UseDesignArtifactsInput {
  readonly enabled: boolean;
  readonly campaign: DesignCampaignDto | null;
  readonly onServerMediaSynced?: (refs: ProductReference[]) => void;
}

export function useDesignArtifacts(input: UseDesignArtifactsInput) {
  const { enabled, campaign, onServerMediaSynced } = input;
  const loaderRef = useRef<LiveArtifactLoader | null>(null);
  if (!loaderRef.current) loaderRef.current = new LiveArtifactLoader();

  const refObjectUrlsRef = useRef<Set<string>>(new Set());
  const onSyncedRef = useRef(onServerMediaSynced);
  onSyncedRef.current = onServerMediaSynced;

  const [artifactStates, setArtifactStates] = useState<Record<string, LiveArtifactViewState>>({});
  const [uploadedServerRefs, setUploadedServerRefs] = useState<ProductReference[]>([]);

  const trackRefObjectUrl = useCallback((url: string) => {
    if (url.startsWith('blob:')) refObjectUrlsRef.current.add(url);
  }, []);

  const revokeRefObjectUrls = useCallback(() => {
    for (const url of refObjectUrlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore non-browser test shims
      }
    }
    refObjectUrlsRef.current.clear();
  }, []);

  useEffect(() => {
    return () => {
      loaderRef.current?.revokeAll();
      revokeRefObjectUrls();
    };
  }, [revokeRefObjectUrls]);

  // Progressively load authenticated PNG blobs for newly completed generation artifacts.
  useEffect(() => {
    if (!enabled || !campaign?.generation) return;
    const loader = loaderRef.current!;
    const controller = new AbortController();

    for (const asset of campaign.generation.assets) {
      const artifactId = (asset.current ?? asset.candidate)?.artifact.id;
      if (!artifactId) continue;
      if (loader.getCachedUrl(artifactId)) continue;

      setArtifactStates(prev => (prev[artifactId] ? prev : { ...prev, [artifactId]: { loading: true } }));
      void loader
        .load(artifactId, controller.signal)
        .then((objectUrl) => {
          setArtifactStates(prev => ({ ...prev, [artifactId]: { objectUrl, loading: false } }));
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          const normalized = normalizeUnknownError(err);
          setArtifactStates(prev => ({
            ...prev,
            [artifactId]: {
              loading: false,
              error: normalized.message || 'Không thể tải ảnh từ máy chủ.',
            },
          }));
        });
    }

    return () => {
      controller.abort();
    };
  }, [enabled, campaign]);

  // Hydrate server-uploaded product reference thumbnails after refresh or campaign load.
  const refSignature = campaign
    ? `${campaign.draft.id}:${campaign.draft.primaryMediaId ?? ''}:${campaign.references.map(r => r.id).join(',')}`
    : '';

  useEffect(() => {
    if (!enabled || !campaign || campaign.references.length === 0) return;
    let active = true;
    const refs = campaign.references;

    void (async () => {
      const hydrated: ProductReference[] = [];
      for (const item of refs) {
        let previewUrl = '';
        try {
          const blob = await fetchProductMediaBlob(item.id);
          previewUrl = URL.createObjectURL(blob);
          trackRefObjectUrl(previewUrl);
        } catch {
          previewUrl = '';
        }
        hydrated.push({
          id: item.id,
          name: item.originalFilename || item.id,
          role: 'unclassified',
          imageUrl: previewUrl,
          isPrimary: campaign.draft.primaryMediaId === item.id,
          source: 'upload',
          fileName: item.originalFilename,
          fileSizeBytes: item.sizeBytes,
          mimeType: item.mediaType,
          addedAt: item.createdAt,
        });
      }
      if (!active) return;
      setUploadedServerRefs(hydrated);
      onSyncedRef.current?.(hydrated);
    })();

    return () => {
      active = false;
    };
  }, [enabled, refSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    artifactStates,
    uploadedServerRefs,
    setUploadedServerRefs,
    trackRefObjectUrl,
  };
}
